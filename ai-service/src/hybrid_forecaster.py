"""
Parsimonious Residual Hybrid Forecasting Engine:
  Stage 1: Empirical Bayes Hierarchical Deseasonalized Adaptive Calendar Base
           (captures true signal: SKU level + weekend/payday multipliers, adaptive to drift)
  Stage 2: Heavily Regularized XGBoost Residual & Scale-Invariant Quantile P90
           (unbiased squared-error residual refinement + heteroscedastic P90 safety stock)
Includes full benchmark against 4 standard formulas (Lag-7, MA-7, MA-14, Calendar Lookup),
Standalone XGBoost, and Empirical Irreducible Noise Floor.
"""

from __future__ import annotations

import warnings
from dataclasses import dataclass, field
from typing import Any

import numpy as np
import pandas as pd
from xgboost import XGBRegressor

from .unified_feature_store import CATEGORICAL_FEATURES, PRE_INFERENCE_FEATURES

warnings.filterwarnings("ignore", category=UserWarning)
warnings.filterwarnings("ignore", category=FutureWarning)


def compute_metrics(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    y_pred_p90: np.ndarray | None = None,
) -> dict[str, float]:
    yt = np.asarray(y_true, dtype=float)
    yp = np.maximum(0.0, np.asarray(y_pred, dtype=float))
    abs_err = np.abs(yt - yp)
    mae = float(np.mean(abs_err))
    rmse = float(np.sqrt(np.mean((yt - yp) ** 2)))
    denom = float(np.sum(np.abs(yt)))
    wape = float((np.sum(abs_err) / denom) * 100.0) if denom > 0 else 0.0
    bias_pct = float(((np.sum(yp) - np.sum(yt)) / denom) * 100.0) if denom > 0 else 0.0
    out: dict[str, float] = {
        "mae": round(mae, 3),
        "rmse": round(rmse, 3),
        "wape_pct": round(wape, 2),
        "bias_pct": round(bias_pct, 2),
    }
    if y_pred_p90 is not None:
        yq = np.maximum(yp, np.asarray(y_pred_p90, dtype=float))
        q = 0.90
        diff = yt - yq
        pinball = float(np.mean(np.maximum(q * diff, (q - 1.0) * diff)))
        coverage = float(np.mean(yt <= yq) * 100.0)
        out["pinball_p90"] = round(pinball, 3)
        out["p90_coverage_pct"] = round(coverage, 2)
    return out


class AdaptiveCalendarBaseModel:
    """
    Stage 1 — Hierarchical Empirical Bayes Deseasonalized Adaptive Calendar Model.

    Separates true calendar/level signal from daily transaction noise:
    - Estimates global (is_weekend, is_payday) multipliers across all 10 SKUs, then applies
      Empirical Bayes shrinkage per SKU proportional to CV^2 so low-volume SKUs do not overfit.
    - Computes strictly causal deseasonalized rolling levels (<= t-1) and tunes adaptive drift
      weight gamma in [0, 0.6] on validation data (0.0 when stationary, >0 when level shifts).
    """

    def __init__(self, horizon: str = "next_1d") -> None:
        self.horizon = horizon
        self.global_multipliers: dict[tuple[int, int], float] = {}
        self.sku_multipliers: dict[str, dict[tuple[int, int], float]] = {}
        self.sku_train_means: dict[str, float] = {}
        self.sku_lead_times: dict[str, int] = {}
        self.outlet_train_mean: float = 1.0
        self.adaptive_gamma: float = 0.0

    def fit_parameters(self, df_train: pd.DataFrame) -> "AdaptiveCalendarBaseModel":
        work = df_train.copy()
        self.outlet_train_mean = float(work["outlet_order_count"].mean()) or 1.0
        sku_means = work.groupby("ingredient_id")["usage_qty"].mean().to_dict()
        self.sku_train_means = {k: max(float(v), 1e-3) for k, v in sku_means.items()}
        self.sku_lead_times = (
            work.groupby("ingredient_id")["supplier_lead_time_days"].first().astype(int).to_dict()
        )

        work["norm_usage"] = work["usage_qty"] / work["ingredient_id"].map(self.sku_train_means)
        g_mult = work.groupby(["is_weekend", "is_payday"])["norm_usage"].mean().to_dict()
        self.global_multipliers = {(int(k[0]), int(k[1])): float(v) for k, v in g_mult.items()}

        self.sku_multipliers = {}
        for ing_id, grp in work.groupby("ingredient_id", sort=True):
            mean_u = self.sku_train_means[ing_id]
            cv = float(grp["usage_qty"].std() / mean_u) if len(grp) > 1 else 0.5
            # Empirical Bayes shrinkage strength proportional to variance-to-mean-squared ratio
            shrink_k = 40.0 * (cv ** 2)
            self.sku_multipliers[ing_id] = {}
            for wk in (0, 1):
                for py in (0, 1):
                    sub = grp[(grp["is_weekend"] == wk) & (grp["is_payday"] == py)]
                    glob_m = self.global_multipliers.get((wk, py), 1.0)
                    if len(sub) == 0:
                        self.sku_multipliers[ing_id][(wk, py)] = glob_m
                    else:
                        local_m = float(sub["usage_qty"].mean()) / mean_u
                        n = len(sub)
                        eb_m = (n * local_m + shrink_k * glob_m) / (n + shrink_k)
                        self.sku_multipliers[ing_id][(wk, py)] = float(eb_m)
        return self

    def enrich_causal_signal_features(self, full_df: pd.DataFrame) -> pd.DataFrame:
        """
        Compute causal deseasonalized rolling levels (strictly <= t-1) and exact future
        calendar multipliers for H+1 and Lead-Time [t+1..t+L].
        Must be called on the continuous chronological panel per SKU before slicing splits.
        """
        frames = []
        for ing_id, grp in full_df.groupby("ingredient_id", sort=True):
            g = grp.sort_values("date").copy()
            dt_series = pd.to_datetime(g["date"])
            lt = int(self.sku_lead_times.get(ing_id, int(g["supplier_lead_time_days"].iloc[0])))
            train_mean = self.sku_train_means.get(ing_id, float(g["usage_qty"].mean()) or 1.0)
            mult_map = self.sku_multipliers.get(ing_id, self.global_multipliers)

            mult_today = np.array(
                [mult_map.get((int(w), int(p)), 1.0) for w, p in zip(g["is_weekend"], g["is_payday"])],
                dtype=float,
            )
            deseas = g["usage_qty"].to_numpy(dtype=float) / np.maximum(mult_today, 0.1)
            deseas_s = pd.Series(deseas, index=g.index)

            # Strictly causal shifted deseasonalized rolling averages [t-w .. t-1]
            g["deseas_roll_28d"] = deseas_s.shift(1).rolling(28, min_periods=7).mean().fillna(train_mean)
            g["deseas_roll_56d"] = deseas_s.shift(1).rolling(56, min_periods=7).mean().fillna(train_mean)
            g["sku_train_mean"] = train_mean
            g["deseas_ratio_28d"] = g["deseas_roll_28d"] / train_mean
            g["deseas_ratio_56d"] = g["deseas_roll_56d"] / train_mean
            g["outlet_rel_14d"] = (
                g["outlet_rolling_14d_orders"].fillna(self.outlet_train_mean) / self.outlet_train_mean
            )

            # Pure-calendar horizon multipliers (zero leakage)
            m_next1 = np.empty(len(g), dtype=float)
            m_lt = np.empty(len(g), dtype=float)
            for idx_i, dt in enumerate(dt_series):
                d1 = dt + pd.Timedelta(days=1)
                w1 = 1 if d1.dayofweek >= 4 else 0
                p1 = 1 if (d1.day >= 25 or d1.day <= 5) else 0
                m_next1[idx_i] = mult_map.get((w1, p1), 1.0)

                s = 0.0
                for step in range(1, lt + 1):
                    dk = dt + pd.Timedelta(days=step)
                    wk = 1 if dk.dayofweek >= 4 else 0
                    pk = 1 if (dk.day >= 25 or dk.day <= 5) else 0
                    s += mult_map.get((wk, pk), 1.0)
                m_lt[idx_i] = s

            g["cal_mult_next_1d"] = m_next1
            g["cal_mult_lt_sum"] = m_lt
            frames.append(g)

        return pd.concat(frames, ignore_index=True).sort_values(["date", "ingredient_id"]).reset_index(drop=True)

    def tune_gamma(self, df_val_enriched: pd.DataFrame, target_col: str) -> float:
        mcol = "cal_mult_next_1d" if self.horizon == "next_1d" else "cal_mult_lt_sum"
        yt = df_val_enriched[target_col].to_numpy(dtype=float)
        best_gamma = 0.0
        best_wape = float("inf")
        for gamma in np.linspace(0.0, 0.60, 13):
            lvl = (1.0 - gamma) * df_val_enriched["sku_train_mean"] + gamma * df_val_enriched["deseas_roll_28d"]
            pred = np.maximum(0.0, lvl.to_numpy(dtype=float) * df_val_enriched[mcol].to_numpy(dtype=float))
            w = compute_metrics(yt, pred)["wape_pct"]
            if w < best_wape - 1e-4:
                best_wape = w
                best_gamma = float(round(gamma, 2))
        self.adaptive_gamma = best_gamma
        return best_gamma

    def predict_enriched(self, df_enriched: pd.DataFrame) -> np.ndarray:
        mcol = "cal_mult_next_1d" if self.horizon == "next_1d" else "cal_mult_lt_sum"
        lvl = (
            (1.0 - self.adaptive_gamma) * df_enriched["sku_train_mean"]
            + self.adaptive_gamma * df_enriched["deseas_roll_28d"]
        )
        return np.maximum(0.0, lvl.to_numpy(dtype=float) * df_enriched[mcol].to_numpy(dtype=float))


class ParsimoniousResidualXGBModel:
    """
    Stage 2 — Regularized Residual & Heteroscedastic Quantile P90 XGBoost.

    Uses only low-variance signal features (no noisy raw daily lags):
    - Point residual model: unbiased `reg:squarederror` with shallow trees (`max_depth=2`),
      strong L2/L1 penalties, and validation-tuned residual weight `beta in [0, 1]`
      (automatically shrinks to 0 when residuals are pure white noise).
    - Quantile P90 model: `reg:quantileerror` (alpha=0.90) on scale-invariant `y / base_pred`
      with conformal calibration on validation data for Dynamic Safety Stock.
    """

    SIGNAL_FEATURES = [
        "deseas_ratio_28d",
        "deseas_ratio_56d",
        "outlet_rel_14d",
        "next_1d_is_weekend",
        "next_1d_is_payday",
        "next_1d_day_of_week",
        "future_lt_weekend_share",
        "future_lt_payday_share",
        "month_sin",
        "month_cos",
        "unit_cost_active",
        "supplier_lead_time_days",
        "shelf_life_days",
    ]
    SIGNAL_CATS = ["ingredient_id", "category"]

    def __init__(self, quantile_alpha: float = 0.90) -> None:
        self.quantile_alpha = quantile_alpha
        self.feature_columns_: list[str] = []
        self.feature_medians_: pd.Series = pd.Series(dtype=float)
        self.residual_model: XGBRegressor | None = None
        self.quantile_model: XGBRegressor | None = None
        self.residual_beta: float = 0.0
        self.quantile_calibration_factor: float = 1.0
        self.sku_p90_floor_ratios: dict[str, float] = {}

    def _prepare_X(self, df_enriched: pd.DataFrame, fit: bool = False) -> pd.DataFrame:
        encoded = pd.get_dummies(
            df_enriched[self.SIGNAL_FEATURES + self.SIGNAL_CATS],
            columns=self.SIGNAL_CATS,
            dtype=float,
        )
        if fit:
            self.feature_columns_ = list(encoded.columns)
            self.feature_medians_ = encoded.median(numeric_only=True).fillna(0.0)
        else:
            encoded = encoded.reindex(columns=self.feature_columns_, fill_value=0.0)
        return encoded.fillna(self.feature_medians_)

    def fit(
        self,
        df_train_enr: pd.DataFrame,
        df_val_enr: pd.DataFrame,
        base_train: np.ndarray,
        base_val: np.ndarray,
        target_col: str,
    ) -> "ParsimoniousResidualXGBModel":
        X_tr = self._prepare_X(df_train_enr, fit=True)
        X_va = self._prepare_X(df_val_enr, fit=False)

        y_tr = df_train_enr[target_col].to_numpy(dtype=float)
        y_va = df_val_enr[target_col].to_numpy(dtype=float)

        res_tr = np.clip((y_tr - base_train) / np.maximum(base_train, 1e-3), -0.6, 0.6)
        res_va = np.clip((y_va - base_val) / np.maximum(base_val, 1e-3), -0.6, 0.6)

        ratio_tr = np.clip(y_tr / np.maximum(base_train, 1e-3), 0.0, 3.0)
        ratio_va = np.clip(y_va / np.maximum(base_val, 1e-3), 0.0, 3.0)

        self.residual_model = XGBRegressor(
            n_estimators=240,
            max_depth=2,
            learning_rate=0.02,
            subsample=0.75,
            colsample_bytree=0.75,
            min_child_weight=25,
            reg_alpha=2.0,
            reg_lambda=25.0,
            objective="reg:squarederror",
            early_stopping_rounds=20,
            random_state=42,
            n_jobs=4,
        )
        self.residual_model.fit(X_tr, res_tr, eval_set=[(X_va, res_va)], verbose=False)

        # Validation gate for residual scaling beta in [0, 1]
        va_res_pred = self.residual_model.predict(X_va)
        best_beta = 0.0
        best_wape = compute_metrics(y_va, base_val)["wape_pct"]
        for beta in np.linspace(0.05, 1.0, 20):
            cand = np.maximum(0.0, base_val * (1.0 + beta * va_res_pred))
            w = compute_metrics(y_va, cand)["wape_pct"]
            # Require at least 0.05% WAPE improvement on val to accept non-zero residual weight
            if w < best_wape - 0.05:
                best_wape = w
                best_beta = float(round(beta, 2))
        self.residual_beta = best_beta

        # Heteroscedastic P90 Quantile Model on scale-invariant y / base_pred ratio
        self.quantile_model = XGBRegressor(
            n_estimators=220,
            max_depth=2,
            learning_rate=0.03,
            subsample=0.80,
            colsample_bytree=0.80,
            min_child_weight=20,
            reg_alpha=1.0,
            reg_lambda=15.0,
            objective="reg:quantileerror",
            quantile_alpha=self.quantile_alpha,
            early_stopping_rounds=20,
            random_state=42,
            n_jobs=4,
        )
        self.quantile_model.fit(X_tr, ratio_tr, eval_set=[(X_va, ratio_va)], verbose=False)

        # Conformal calibration on validation split so empirical coverage aligns tightly to 90%
        va_q_ratio = np.maximum(1.04, self.quantile_model.predict(X_va))
        cal_raw = float(np.quantile(ratio_va / va_q_ratio, self.quantile_alpha))
        self.quantile_calibration_factor = float(np.clip(cal_raw, 1.0, 1.25))

        # Per-SKU empirical P90 ratio floor (shrunk toward global) to protect high-variance low-volume SKUs
        global_q90 = float(np.quantile(ratio_tr, self.quantile_alpha))
        self.sku_p90_floor_ratios = {}
        tmp_tr = df_train_enr[["ingredient_id"]].copy()
        tmp_tr["ratio"] = ratio_tr
        for ing_id, grp in tmp_tr.groupby("ingredient_id"):
            sku_q90 = float(np.quantile(grp["ratio"], self.quantile_alpha))
            self.sku_p90_floor_ratios[ing_id] = float(0.7 * sku_q90 + 0.3 * global_q90)
        return self

    def predict(self, df_enriched: pd.DataFrame, base_pred: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        assert self.residual_model is not None and self.quantile_model is not None
        X = self._prepare_X(df_enriched, fit=False)
        res_adj = self.residual_model.predict(X)
        hybrid_p50 = np.maximum(0.0, base_pred * (1.0 + self.residual_beta * res_adj))

        q_ratio_raw = np.maximum(1.04, self.quantile_model.predict(X)) * self.quantile_calibration_factor
        sku_floor = df_enriched["ingredient_id"].map(self.sku_p90_floor_ratios).fillna(1.15).to_numpy(dtype=float)
        eff_q_ratio = np.maximum(q_ratio_raw, 0.92 * sku_floor)
        hybrid_p90 = np.maximum(hybrid_p50 * 1.04, base_pred * eff_q_ratio)
        return hybrid_p50, hybrid_p90

    def top_feature_importances(self, top_n: int = 10) -> list[dict[str, Any]]:
        if self.quantile_model is None:
            return []
        imp = self.quantile_model.feature_importances_
        pairs = sorted(zip(self.feature_columns_, imp), key=lambda kv: kv[1], reverse=True)[:top_n]
        return [{"feature": name, "importance": round(float(val), 4)} for name, val in pairs]


class StandaloneXGBBenchmark:
    """Reference standalone Global XGBoost using all raw features (demonstrates noise overfitting vs Parsimonious Hybrid)."""

    def __init__(self) -> None:
        self.sku_scales: dict[str, float] = {}
        self.cols_: list[str] = []
        self.meds_: pd.Series = pd.Series(dtype=float)
        self.model: XGBRegressor | None = None

    def _prep(self, df: pd.DataFrame, fit: bool = False) -> pd.DataFrame:
        enc = pd.get_dummies(
            df[PRE_INFERENCE_FEATURES + CATEGORICAL_FEATURES],
            columns=CATEGORICAL_FEATURES,
            dtype=float,
        )
        if fit:
            self.cols_ = list(enc.columns)
            self.meds_ = enc.median(numeric_only=True).fillna(0.0)
        else:
            enc = enc.reindex(columns=self.cols_, fill_value=0.0)
        return enc.fillna(self.meds_)

    def fit(self, df_train: pd.DataFrame, df_val: pd.DataFrame, target_col: str) -> "StandaloneXGBBenchmark":
        for ing_id, g in df_train.groupby("ingredient_id"):
            self.sku_scales[ing_id] = max(float(g[target_col].mean()), 1e-3)
        X_tr = self._prep(df_train, fit=True)
        y_tr = df_train[target_col].to_numpy(dtype=float) / df_train["ingredient_id"].map(self.sku_scales).to_numpy(dtype=float)
        X_va = self._prep(df_val, fit=False)
        y_va = df_val[target_col].to_numpy(dtype=float) / df_val["ingredient_id"].map(self.sku_scales).to_numpy(dtype=float)

        self.model = XGBRegressor(
            n_estimators=260,
            max_depth=4,
            learning_rate=0.03,
            subsample=0.85,
            colsample_bytree=0.85,
            min_child_weight=5,
            reg_lambda=2.0,
            objective="reg:squarederror",
            early_stopping_rounds=25,
            random_state=42,
            n_jobs=4,
        )
        self.model.fit(X_tr, y_tr, eval_set=[(X_va, y_va)], verbose=False)
        return self

    def predict(self, df: pd.DataFrame) -> np.ndarray:
        assert self.model is not None
        X = self._prep(df, fit=False)
        scales = df["ingredient_id"].map(self.sku_scales).fillna(1.0).to_numpy(dtype=float)
        return np.maximum(0.0, self.model.predict(X) * scales)


@dataclass
class HorizonHybridModel:
    horizon: str
    target_col: str
    base_model: AdaptiveCalendarBaseModel
    residual_xgb: ParsimoniousResidualXGBModel
    adaptive_gamma: float = 0.0
    residual_beta: float = 0.0

    def predict_panel(self, full_unified_df: pd.DataFrame) -> pd.DataFrame:
        enriched = self.base_model.enrich_causal_signal_features(full_unified_df)
        base_p50 = self.base_model.predict_enriched(enriched)
        hyb_p50, hyb_p90 = self.residual_xgb.predict(enriched, base_p50)
        out = enriched.copy()
        out["base_p50"] = base_p50
        out["hybrid_p50"] = hyb_p50
        out["hybrid_p90"] = hyb_p90
        return out


class HybridReplenishmentForecaster:
    """Dual-horizon (H+1 and Lead-Time L) Parsimonious Residual Hybrid Forecasting System."""

    def __init__(self, quantile_alpha: float = 0.90) -> None:
        self.quantile_alpha = quantile_alpha
        self.models: dict[str, HorizonHybridModel] = {}
        self.evaluation_report: dict[str, Any] = {}

    @staticmethod
    def _formula_predictions(
        df_split: pd.DataFrame,
        df_train_ref: pd.DataFrame,
        horizon: str,
        target_col: str,
    ) -> dict[str, np.ndarray]:
        lt_mult = 1.0 if horizon == "next_1d" else df_split["supplier_lead_time_days"].to_numpy(dtype=float)
        lag7 = (
            df_split["lag_7d_usage_qty"]
            .fillna(df_split["rolling_7d_usage_mean"])
            .fillna(0.0)
            .to_numpy(dtype=float)
            * lt_mult
        )
        ma7 = df_split["rolling_7d_usage_mean"].fillna(0.0).to_numpy(dtype=float) * lt_mult
        ma14 = df_split["rolling_14d_usage_mean"].fillna(0.0).to_numpy(dtype=float) * lt_mult

        cal_grp = (
            ["ingredient_id", "next_1d_is_weekend", "next_1d_is_payday"]
            if horizon == "next_1d"
            else ["ingredient_id", "future_lt_weekend_days", "future_lt_payday_days"]
        )
        cal_table = df_train_ref.groupby(cal_grp)[target_col].mean().rename("_cal_pred")
        cal_merged = df_split[cal_grp].merge(cal_table, on=cal_grp, how="left")
        cal_lookup = cal_merged["_cal_pred"].fillna(pd.Series(ma14, index=cal_merged.index)).to_numpy(dtype=float)

        # In-split oracle (empirical irreducible noise floor for signal-vs-noise diagnostic only)
        oracle = df_split.groupby(cal_grp)[target_col].transform("mean").to_numpy(dtype=float)

        return {
            "rumus_lag7": np.maximum(0.0, lag7),
            "rumus_ma7": np.maximum(0.0, ma7),
            "rumus_ma14": np.maximum(0.0, ma14),
            "rumus_calendar_lookup": np.maximum(0.0, cal_lookup),
            "noise_floor_oracle": np.maximum(0.0, oracle),
        }

    def _fit_horizon(
        self,
        unified_df: pd.DataFrame,
        horizon: str,
        target_col: str,
    ) -> tuple[HorizonHybridModel, dict[str, Any]]:
        # Stage 1 fit strictly on train split (zero leakage)
        train_raw = unified_df[unified_df["dataset_split"] == "train"].copy()
        base_eval = AdaptiveCalendarBaseModel(horizon=horizon).fit_parameters(train_raw)
        enriched_all = base_eval.enrich_causal_signal_features(unified_df)

        ready = enriched_all.dropna(
            subset=[target_col, "lag_14d_usage_qty", "rolling_14d_usage_mean"]
        ).copy()
        df_tr = ready[ready["dataset_split"] == "train"].copy()
        df_va = ready[ready["dataset_split"] == "val"].copy()
        df_te = ready[ready["dataset_split"] == "test"].copy()

        gamma = base_eval.tune_gamma(df_va, target_col)
        base_tr = base_eval.predict_enriched(df_tr)
        base_va = base_eval.predict_enriched(df_va)
        base_te = base_eval.predict_enriched(df_te)

        # Stage 2 residual & P90 quantile XGBoost
        res_xgb = ParsimoniousResidualXGBModel(quantile_alpha=self.quantile_alpha).fit(
            df_tr, df_va, base_tr, base_va, target_col
        )
        hyb_va_p50, hyb_va_p90 = res_xgb.predict(df_va, base_va)
        hyb_te_p50, hyb_te_p90 = res_xgb.predict(df_te, base_te)

        # Reference benchmark: standalone unpruned XGBoost on raw lag features
        raw_xgb = StandaloneXGBBenchmark().fit(df_tr, df_va, target_col)
        raw_xgb_va = raw_xgb.predict(df_va)
        raw_xgb_te = raw_xgb.predict(df_te)

        eval_summary: dict[str, Any] = {
            "horizon": horizon,
            "target_col": target_col,
            "hyperparameters": {
                "adaptive_level_gamma": gamma,
                "residual_xgb_beta": res_xgb.residual_beta,
                "quantile_alpha": self.quantile_alpha,
                "conformal_p90_factor": round(res_xgb.quantile_calibration_factor, 4),
                "xgb_max_depth": 2,
                "xgb_min_child_weight": 25,
                "xgb_reg_lambda": 25.0,
            },
            "global_regime_multipliers": {
                f"wknd{k[0]}_pay{k[1]}": round(v, 4)
                for k, v in sorted(base_eval.global_multipliers.items())
            },
            "top_quantile_features": res_xgb.top_feature_importances(10),
            "splits": {},
            "per_ingredient_test": [],
            "test_predictions_sample": [],
        }

        split_bundles = [
            ("val", df_va, base_va, raw_xgb_va, hyb_va_p50, hyb_va_p90),
            ("test", df_te, base_te, raw_xgb_te, hyb_te_p50, hyb_te_p90),
        ]
        for sp_name, sp_df, sp_base, sp_raw_xgb, sp_hyb_p50, sp_hyb_p90 in split_bundles:
            if len(sp_df) == 0:
                continue
            yt = sp_df[target_col].to_numpy(dtype=float)
            formulas = self._formula_predictions(sp_df, df_tr, horizon, target_col)

            eval_summary["splits"][sp_name] = {
                "samples": int(len(sp_df)),
                "rumus_lag7": compute_metrics(yt, formulas["rumus_lag7"]),
                "rumus_ma7": compute_metrics(yt, formulas["rumus_ma7"]),
                "rumus_ma14": compute_metrics(yt, formulas["rumus_ma14"]),
                "rumus_calendar_lookup": compute_metrics(yt, formulas["rumus_calendar_lookup"]),
                "standalone_xgboost": compute_metrics(yt, sp_raw_xgb),
                "adaptive_calendar_base": compute_metrics(yt, sp_base),
                "hybrid_ensemble": compute_metrics(yt, sp_hyb_p50, sp_hyb_p90),
                "noise_floor_oracle": compute_metrics(yt, formulas["noise_floor_oracle"]),
                # Backward-compatible aliases
                "seasonal_naive": compute_metrics(
                    yt, formulas["rumus_lag7"] if horizon == "next_1d" else formulas["rumus_ma7"]
                ),
            }

            if sp_name == "test":
                for ing_id, idx in sp_df.groupby("ingredient_id", sort=True).groups.items():
                    pos = sp_df.index.get_indexer(idx)
                    yt_i = sp_df.loc[idx, target_col].to_numpy(dtype=float)
                    ing_name = str(sp_df.loc[idx, "ingredient_name"].iloc[0])
                    cat = str(sp_df.loc[idx, "category"].iloc[0])
                    eval_summary["per_ingredient_test"].append(
                        {
                            "ingredient_id": ing_id,
                            "ingredient_name": ing_name,
                            "category": cat,
                            "rumus_lag7": compute_metrics(yt_i, formulas["rumus_lag7"][pos]),
                            "rumus_ma14": compute_metrics(yt_i, formulas["rumus_ma14"][pos]),
                            "rumus_calendar_lookup": compute_metrics(
                                yt_i, formulas["rumus_calendar_lookup"][pos]
                            ),
                            "standalone_xgboost": compute_metrics(yt_i, sp_raw_xgb[pos]),
                            "hybrid_ensemble": compute_metrics(
                                yt_i, sp_hyb_p50[pos], sp_hyb_p90[pos]
                            ),
                            "noise_floor_oracle": compute_metrics(
                                yt_i, formulas["noise_floor_oracle"][pos]
                            ),
                        }
                    )

                # Store compact test time-series actual vs predicted for Streamlit & Notebook monitoring
                for row_i in range(len(sp_df)):
                    r = sp_df.iloc[row_i]
                    eval_summary["test_predictions_sample"].append(
                        {
                            "date": str(r["date"]),
                            "ingredient_id": str(r["ingredient_id"]),
                            "ingredient_name": str(r["ingredient_name"]),
                            "actual": round(float(yt[row_i]), 2),
                            "rumus_ma14": round(float(formulas["rumus_ma14"][row_i]), 2),
                            "rumus_calendar_lookup": round(
                                float(formulas["rumus_calendar_lookup"][row_i]), 2
                            ),
                            "hybrid_p50": round(float(sp_hyb_p50[row_i]), 2),
                            "hybrid_p90": round(float(sp_hyb_p90[row_i]), 2),
                        }
                    )

        # Final production model: refit Empirical Bayes parameters on train+val (preserving val-tuned gamma & beta)
        prod_base = AdaptiveCalendarBaseModel(horizon=horizon).fit_parameters(
            unified_df[unified_df["dataset_split"].isin(["train", "val"])].copy()
        )
        prod_base.adaptive_gamma = gamma

        prod_model = HorizonHybridModel(
            horizon=horizon,
            target_col=target_col,
            base_model=prod_base,
            residual_xgb=res_xgb,
            adaptive_gamma=gamma,
            residual_beta=res_xgb.residual_beta,
        )
        return prod_model, eval_summary

    def fit(self, unified_df: pd.DataFrame) -> "HybridReplenishmentForecaster":
        next_1d_model, next_1d_eval = self._fit_horizon(
            unified_df, horizon="next_1d", target_col="target_next_1d_usage_qty"
        )
        lt_model, lt_eval = self._fit_horizon(
            unified_df, horizon="lead_time", target_col="target_lead_time_usage_qty"
        )
        self.models = {
            "next_1d": next_1d_model,
            "lead_time": lt_model,
        }
        self.evaluation_report = {
            "next_1d": next_1d_eval,
            "lead_time": lt_eval,
        }
        return self

    def predict_latest(self, unified_df: pd.DataFrame) -> pd.DataFrame:
        """Predict H+1 and Lead-Time L (P50 & P90) on the latest operational date per ingredient."""
        p1_panel = self.models["next_1d"].predict_panel(unified_df)
        plt_panel = self.models["lead_time"].predict_panel(unified_df)

        latest_date = unified_df["date"].max()
        p1_latest = (
            p1_panel[p1_panel["date"] == latest_date]
            .sort_values("ingredient_id")
            .reset_index(drop=True)
        )
        plt_latest = (
            plt_panel[plt_panel["date"] == latest_date]
            .sort_values("ingredient_id")
            .reset_index(drop=True)
        )

        out = p1_latest[
            [
                "date",
                "ingredient_id",
                "ingredient_name",
                "category",
                "unit",
                "supplier_id",
                "supplier_name",
                "moq",
                "order_step",
                "shelf_life_days",
                "reorder_point",
                "supplier_lead_time_days",
                "unit_cost_active",
                "rolling_7d_usage_mean",
                "rolling_7d_usage_std",
                "rolling_14d_usage_mean",
                "rolling_7d_shrinkage_rate",
            ]
        ].copy()
        out["pred_next_1d_base"] = np.round(p1_latest["base_p50"], 2)
        out["pred_next_1d_p50"] = np.round(p1_latest["hybrid_p50"], 2)
        out["pred_next_1d_p90"] = np.round(p1_latest["hybrid_p90"], 2)
        out["pred_lead_time_base"] = np.round(plt_latest["base_p50"], 2)
        out["pred_lead_time_p50"] = np.round(plt_latest["hybrid_p50"], 2)
        out["pred_lead_time_p90"] = np.round(plt_latest["hybrid_p90"], 2)
        return out

    def forecast_daily_series(
        self,
        unified_df: pd.DataFrame,
        horizon_days: int = 14,
        history_days: int = 21,
    ) -> dict[str, dict[str, Any]]:
        """
        Generate continuous daily series per ingredient:
        - `history_21d`: last `history_days` actual daily usage points with weekend/payday flags.
        - `forecast_14d`: next `horizon_days` calendar-aware daily P50 & P90 predictions
          from the trained Parsimonious Residual Hybrid (`next_1d`) model.
        """
        m_1d = self.models["next_1d"]
        base_m = m_1d.base_model
        enriched = base_m.enrich_causal_signal_features(unified_df)
        latest_date = pd.to_datetime(enriched["date"].max())

        history_by_ing: dict[str, list[dict[str, Any]]] = {}
        future_rows: list[dict[str, Any]] = []
        future_base_preds: list[float] = []

        for ing_id, grp in enriched.groupby("ingredient_id", sort=True):
            g = grp.sort_values("date").copy()
            hist_slice = g.tail(history_days)
            history_by_ing[str(ing_id)] = [
                {
                    "date": str(r["date"])[:10],
                    "actual_qty": round(float(r["usage_qty"]), 1),
                    "is_weekend": int(r["is_weekend"]),
                    "is_payday": int(r["is_payday"]),
                }
                for _, r in hist_slice.iterrows()
            ]

            last_row = g.iloc[-1].to_dict()
            lvl = float(
                (1.0 - base_m.adaptive_gamma) * float(last_row["sku_train_mean"])
                + base_m.adaptive_gamma * float(last_row["deseas_roll_28d"])
            )
            mult_map = base_m.sku_multipliers.get(str(ing_id), base_m.global_multipliers)

            for step in range(1, horizon_days + 1):
                fk = latest_date + pd.Timedelta(days=step)
                wk = 1 if fk.dayofweek >= 4 else 0
                py = 1 if (fk.day >= 25 or fk.day <= 5) else 0
                dow = int(fk.dayofweek)
                m_angle = 2.0 * np.pi * (float(fk.month) / 12.0)

                row_copy = dict(last_row)
                row_copy["date"] = fk.strftime("%Y-%m-%d")
                row_copy["_day_offset"] = step
                row_copy["next_1d_is_weekend"] = wk
                row_copy["next_1d_is_payday"] = py
                row_copy["next_1d_day_of_week"] = dow
                row_copy["month_sin"] = float(np.sin(m_angle))
                row_copy["month_cos"] = float(np.cos(m_angle))
                future_rows.append(row_copy)
                future_base_preds.append(max(0.0, lvl * float(mult_map.get((wk, py), 1.0))))

        fut_df = pd.DataFrame(future_rows)
        base_arr = np.asarray(future_base_preds, dtype=float)
        hyb_p50, hyb_p90 = m_1d.residual_xgb.predict(fut_df, base_arr)
        fut_df["pred_p50"] = np.round(hyb_p50, 1)
        fut_df["pred_p90"] = np.round(np.maximum(hyb_p50, hyb_p90), 1)

        out: dict[str, dict[str, Any]] = {}
        for ing_id, grp in fut_df.groupby("ingredient_id", sort=True):
            g_sorted = grp.sort_values("_day_offset")
            out[str(ing_id)] = {
                "history_21d": history_by_ing.get(str(ing_id), []),
                "forecast_14d": [
                    {
                        "date": str(r["date"]),
                        "day_offset": int(r["_day_offset"]),
                        "pred_p50": float(r["pred_p50"]),
                        "pred_p90": float(r["pred_p90"]),
                        "is_weekend": int(r["next_1d_is_weekend"]),
                        "is_payday": int(r["next_1d_is_payday"]),
                    }
                    for _, r in g_sorted.iterrows()
                ],
            }
        return out
