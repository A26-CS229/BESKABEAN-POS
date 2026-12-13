"""Hybrid Demand Forecasting Engine: Per-SKU Statistical Time-Series + Global Panel XGBoost (P50 & P90)."""

from __future__ import annotations

import warnings
from dataclasses import dataclass, field
from typing import Any

import numpy as np
import pandas as pd
from sklearn.linear_model import RidgeCV
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from statsmodels.tsa.holtwinters import ExponentialSmoothing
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
    out: dict[str, float] = {
        "mae": round(mae, 3),
        "rmse": round(rmse, 3),
        "wape_pct": round(wape, 2),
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


class PerSkuStatisticalModel:
    """
    Base Model 1: Statistical Time-Series (Holt-Winters Seasonal Decomposition + Exogenous Ridge).
    Uses statsmodels ExponentialSmoothing (weekly period=7) fitted strictly on training history
    to extract multiplicative/additive day-of-week seasonality, combined with Ridge regression
    over causal lags, rolling means, and pure-calendar horizon indicators.
    """

    TS_FEATURES_1D = [
        "hw_seasonal_expected",
        "lag_1d_usage_qty",
        "lag_7d_usage_qty",
        "lag_14d_usage_qty",
        "rolling_7d_usage_mean",
        "rolling_14d_usage_mean",
        "next_1d_is_weekend",
        "next_1d_is_payday",
        "outlet_rolling_7d_orders",
        "unit_cost_active",
    ]

    TS_FEATURES_LT = [
        "hw_seasonal_expected",
        "lag_1d_usage_qty",
        "lag_7d_usage_qty",
        "lag_14d_usage_qty",
        "rolling_7d_usage_mean",
        "rolling_14d_usage_mean",
        "future_lt_weekend_days",
        "future_lt_payday_days",
        "outlet_rolling_7d_orders",
        "unit_cost_active",
    ]

    def __init__(self, horizon: str = "next_1d") -> None:
        self.horizon = horizon
        self.feature_cols = self.TS_FEATURES_1D if horizon == "next_1d" else self.TS_FEATURES_LT
        self.sku_models: dict[str, Pipeline] = {}
        self.sku_dow_multipliers: dict[str, dict[int, float]] = {}
        self.sku_medians: dict[str, pd.Series] = {}
        self.sku_lead_times: dict[str, int] = {}

    def _fit_hw_dow_profile(self, sku_df: pd.DataFrame) -> dict[int, float]:
        series = sku_df.sort_values("date")["usage_qty"].astype(float).reset_index(drop=True)
        mean_val = float(series.mean()) if float(series.mean()) > 0 else 1.0
        dow_means = sku_df.groupby("day_of_week")["usage_qty"].mean().to_dict()
        fallback = {d: float(dow_means.get(d, mean_val)) / mean_val for d in range(7)}

        if len(series) >= 21 and (series > 0).sum() >= 14:
            try:
                hw = ExponentialSmoothing(
                    series.clip(lower=0.0),
                    trend="add",
                    seasonal="add",
                    seasonal_periods=7,
                    initialization_method="estimated",
                ).fit(optimized=True)
                # Map fitted seasonal component back to day_of_week
                tmp = sku_df.sort_values("date")[["day_of_week"]].copy()
                tmp["hw_fitted"] = np.maximum(0.0, hw.fittedvalues.to_numpy())
                hw_dow = tmp.groupby("day_of_week")["hw_fitted"].mean().to_dict()
                hw_mean = float(np.mean(list(hw_dow.values()))) or mean_val
                return {d: float(hw_dow.get(d, hw_mean)) / hw_mean for d in range(7)}
            except Exception:
                return fallback
        return fallback

    def _compute_hw_expected(self, grp: pd.DataFrame, ing_id: str) -> np.ndarray:
        dow_mult = self.sku_dow_multipliers[ing_id]
        base_level = (
            grp["rolling_14d_usage_mean"]
            .fillna(grp["rolling_7d_usage_mean"])
            .fillna(grp["lag_7d_usage_qty"])
            .fillna(grp["lag_1d_usage_qty"])
            .fillna(1.0)
            .to_numpy(dtype=float)
        )
        if self.horizon == "next_1d":
            next_dow = grp["next_1d_day_of_week"].astype(int).to_numpy()
            factors = np.array([dow_mult.get(int(d), 1.0) for d in next_dow], dtype=float)
            return np.maximum(0.0, base_level * factors)

        lt = self.sku_lead_times[ing_id]
        cur_dow = grp["day_of_week"].astype(int).to_numpy()
        total_factor = np.zeros(len(grp), dtype=float)
        for step in range(1, lt + 1):
            step_dow = (cur_dow + step) % 7
            total_factor += np.array([dow_mult.get(int(d), 1.0) for d in step_dow], dtype=float)
        return np.maximum(0.0, base_level * total_factor)

    def fit(self, df_train: pd.DataFrame, target_col: str) -> "PerSkuStatisticalModel":
        for ing_id, grp in df_train.groupby("ingredient_id", sort=True):
            g = grp.sort_values("date").copy()
            self.sku_lead_times[ing_id] = int(g["supplier_lead_time_days"].iloc[0])
            self.sku_dow_multipliers[ing_id] = self._fit_hw_dow_profile(g)
            g["hw_seasonal_expected"] = self._compute_hw_expected(g, ing_id)

            valid = g.dropna(subset=[target_col]).copy()
            medians = valid[self.feature_cols].median(numeric_only=True).fillna(0.0)
            self.sku_medians[ing_id] = medians
            X = valid[self.feature_cols].fillna(medians)
            y = valid[target_col].to_numpy(dtype=float)

            pipe = Pipeline(
                [
                    ("scaler", StandardScaler()),
                    ("ridge", RidgeCV(alphas=(5.0, 20.0, 60.0, 150.0, 400.0))),
                ]
            )
            pipe.fit(X, y)
            self.sku_models[ing_id] = pipe
        return self

    def predict(self, df: pd.DataFrame) -> np.ndarray:
        preds = np.zeros(len(df), dtype=float)
        for ing_id, idx in df.groupby("ingredient_id").groups.items():
            grp = df.loc[idx].copy()
            if ing_id not in self.sku_models:
                preds[df.index.get_indexer(idx)] = (
                    grp["rolling_7d_usage_mean"].fillna(0.0).to_numpy(dtype=float)
                )
                continue
            grp["hw_seasonal_expected"] = self._compute_hw_expected(grp, ing_id)
            X = grp[self.feature_cols].fillna(self.sku_medians[ing_id])
            sku_pred = np.maximum(0.0, self.sku_models[ing_id].predict(X))
            preds[df.index.get_indexer(idx)] = sku_pred
        return preds


class GlobalPanelXGBModel:
    """
    Base Model 2: Scale-Normalized Global Panel XGBoost (Point P50 + Upper Quantile P90).
    Normalizes targets by each SKU's causal baseline scale so all 10 SKUs (from 10 pcs/day to
    8,000+ ml/day) contribute equally to tree splits across the unified panel.
    """

    def __init__(self, horizon: str = "next_1d", quantile_alpha: float = 0.90) -> None:
        self.horizon = horizon
        self.quantile_alpha = quantile_alpha
        self.sku_scales: dict[str, float] = {}
        self.feature_columns_: list[str] = []
        self.feature_medians_: pd.Series = pd.Series(dtype=float)
        self.point_model: XGBRegressor | None = None
        self.quantile_model: XGBRegressor | None = None
        self.quantile_calibration_factor: float = 1.0

    def _prepare_features(self, df: pd.DataFrame, fit: bool = False) -> pd.DataFrame:
        work = df.copy()
        # Add scale-invariant relative ratio features (crucial for cross-SKU panel learning)
        scale_series = work["ingredient_id"].map(self.sku_scales).fillna(1.0).clip(lower=1e-3)
        lt_series = work["supplier_lead_time_days"].astype(float).clip(lower=1.0)
        denom_1d = scale_series / (lt_series if self.horizon == "lead_time" else 1.0)

        work["rel_lag_1d"] = work["lag_1d_usage_qty"] / denom_1d
        work["rel_lag_7d"] = work["lag_7d_usage_qty"] / denom_1d
        work["rel_lag_14d"] = work["lag_14d_usage_qty"] / denom_1d
        work["rel_rolling_7d_mean"] = work["rolling_7d_usage_mean"] / denom_1d
        work["rel_rolling_14d_mean"] = work["rolling_14d_usage_mean"] / denom_1d
        work["rel_rolling_7d_cv"] = work["rolling_7d_usage_std"] / work["rolling_7d_usage_mean"].clip(lower=1e-3)

        num_cols = PRE_INFERENCE_FEATURES + [
            "rel_lag_1d",
            "rel_lag_7d",
            "rel_lag_14d",
            "rel_rolling_7d_mean",
            "rel_rolling_14d_mean",
            "rel_rolling_7d_cv",
        ]
        encoded = pd.get_dummies(
            work[num_cols + CATEGORICAL_FEATURES],
            columns=CATEGORICAL_FEATURES,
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
        df_train: pd.DataFrame,
        df_val: pd.DataFrame,
        target_col: str,
    ) -> "GlobalPanelXGBModel":
        train_valid = df_train.dropna(subset=[target_col]).copy()
        val_valid = df_val.dropna(subset=[target_col]).copy()

        for ing_id, grp in train_valid.groupby("ingredient_id"):
            mean_target = float(grp[target_col].mean())
            self.sku_scales[ing_id] = mean_target if mean_target > 0 else 1.0

        X_train = self._prepare_features(train_valid, fit=True)
        y_train_norm = (
            train_valid[target_col].to_numpy(dtype=float)
            / train_valid["ingredient_id"].map(self.sku_scales).to_numpy(dtype=float)
        )

        X_val = self._prepare_features(val_valid, fit=False)
        y_val_norm = (
            val_valid[target_col].to_numpy(dtype=float)
            / val_valid["ingredient_id"].map(self.sku_scales).to_numpy(dtype=float)
        )

        self.point_model = XGBRegressor(
            n_estimators=400,
            max_depth=3,
            learning_rate=0.03,
            subsample=0.80,
            colsample_bytree=0.80,
            min_child_weight=8,
            reg_alpha=1.0,
            reg_lambda=5.0,
            objective="reg:absoluteerror",
            early_stopping_rounds=30,
            random_state=42,
            n_jobs=4,
        )
        self.point_model.fit(
            X_train,
            y_train_norm,
            eval_set=[(X_val, y_val_norm)],
            verbose=False,
        )

        self.quantile_model = XGBRegressor(
            n_estimators=320,
            max_depth=3,
            learning_rate=0.03,
            subsample=0.80,
            colsample_bytree=0.80,
            min_child_weight=8,
            reg_alpha=1.0,
            reg_lambda=5.0,
            objective="reg:quantileerror",
            quantile_alpha=self.quantile_alpha,
            early_stopping_rounds=30,
            random_state=42,
            n_jobs=4,
        )
        self.quantile_model.fit(
            X_train,
            y_train_norm,
            eval_set=[(X_val, y_val_norm)],
            verbose=False,
        )

        # Conformal quantile calibration on validation split to align empirical P90 coverage
        raw_val_q = np.maximum(0.0, self.quantile_model.predict(X_val))
        raw_val_p = np.maximum(0.0, self.point_model.predict(X_val))
        ratios = y_val_norm / np.maximum(np.maximum(raw_val_q, raw_val_p), 1e-3)
        cal_factor = float(np.quantile(ratios, self.quantile_alpha))
        self.quantile_calibration_factor = float(np.clip(cal_factor, 0.95, 1.25))
        return self

    def predict(self, df: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
        assert self.point_model is not None and self.quantile_model is not None
        X = self._prepare_features(df, fit=False)
        scales = df["ingredient_id"].map(self.sku_scales).fillna(1.0).to_numpy(dtype=float)

        pred_p50 = np.maximum(0.0, self.point_model.predict(X) * scales)
        pred_p90_raw = np.maximum(0.0, self.quantile_model.predict(X) * scales * self.quantile_calibration_factor)
        pred_p90 = np.maximum(pred_p50 * 1.03, pred_p90_raw)
        return pred_p50, pred_p90

    def top_feature_importances(self, top_n: int = 12) -> list[dict[str, Any]]:
        if self.point_model is None:
            return []
        imp = self.point_model.feature_importances_
        pairs = sorted(
            zip(self.feature_columns_, imp),
            key=lambda kv: kv[1],
            reverse=True,
        )[:top_n]
        return [{"feature": name, "importance": round(float(val), 4)} for name, val in pairs]


@dataclass
class HorizonHybridModel:
    horizon: str
    target_col: str
    ts_model: PerSkuStatisticalModel
    xgb_model: GlobalPanelXGBModel
    blend_weights: dict[str, float] = field(default_factory=dict)  # alpha for XGB, (1-alpha) for TS

    def predict(self, df: pd.DataFrame) -> dict[str, np.ndarray]:
        ts_pred = self.ts_model.predict(df)
        xgb_p50, xgb_p90 = self.xgb_model.predict(df)
        alphas = df["ingredient_id"].map(self.blend_weights).fillna(0.5).to_numpy(dtype=float)
        hybrid_p50 = np.maximum(0.0, alphas * xgb_p50 + (1.0 - alphas) * ts_pred)
        # Ensure quantile upper bound always sits safely above hybrid point estimate
        hybrid_p90 = np.maximum(xgb_p90, hybrid_p50 + np.maximum(0.0, xgb_p90 - xgb_p50))
        return {
            "ts_p50": ts_pred,
            "xgb_p50": xgb_p50,
            "hybrid_p50": hybrid_p50,
            "hybrid_p90": hybrid_p90,
        }


class HybridReplenishmentForecaster:
    """Dual-horizon (H+1 and Lead-Time L) Hybrid Forecasting System with per-SKU optimal blending."""

    def __init__(self, quantile_alpha: float = 0.90) -> None:
        self.quantile_alpha = quantile_alpha
        self.models: dict[str, HorizonHybridModel] = {}
        self.evaluation_report: dict[str, Any] = {}

    @staticmethod
    def _seasonal_naive_baseline(df: pd.DataFrame, horizon: str) -> np.ndarray:
        if horizon == "next_1d":
            return (
                df["lag_7d_usage_qty"]
                .fillna(df["rolling_7d_usage_mean"])
                .fillna(df["lag_1d_usage_qty"])
                .fillna(0.0)
                .to_numpy(dtype=float)
            )
        daily_base = (
            df["rolling_7d_usage_mean"]
            .fillna(df["lag_7d_usage_qty"])
            .fillna(df["lag_1d_usage_qty"])
            .fillna(0.0)
            .to_numpy(dtype=float)
        )
        return daily_base * df["supplier_lead_time_days"].to_numpy(dtype=float)

    def _fit_horizon(
        self,
        df: pd.DataFrame,
        horizon: str,
        target_col: str,
    ) -> tuple[HorizonHybridModel, dict[str, Any]]:
        # Drop early warmup rows with missing lag_14 so all models are compared on identical samples
        ready = df.dropna(subset=[target_col, "lag_14d_usage_qty", "rolling_14d_usage_mean"]).copy()
        df_train = ready[ready["dataset_split"] == "train"].copy()
        df_val = ready[ready["dataset_split"] == "val"].copy()
        df_test = ready[ready["dataset_split"] == "test"].copy()

        ts_model = PerSkuStatisticalModel(horizon=horizon).fit(df_train, target_col)
        xgb_model = GlobalPanelXGBModel(
            horizon=horizon, quantile_alpha=self.quantile_alpha
        ).fit(df_train, df_val, target_col)

        # Tune global optimal blend weight first, then regularized per-SKU weights shrunk toward global
        # to prevent overfitting on a 61-day validation window while keeping true hybrid diversity.
        val_ts = ts_model.predict(df_val)
        val_xgb_p50, _ = xgb_model.predict(df_val)
        val_yt_all = df_val[target_col].to_numpy(dtype=float)

        best_global_alpha = 0.45
        best_global_err = float("inf")
        for alpha in np.linspace(0.20, 0.80, 25):
            cand = alpha * val_xgb_p50 + (1.0 - alpha) * val_ts
            err = float(np.sum(np.abs(val_yt_all - cand)))
            if err < best_global_err:
                best_global_err = err
                best_global_alpha = float(round(alpha, 2))

        blend_weights: dict[str, float] = {}
        for ing_id, idx in df_val.groupby("ingredient_id").groups.items():
            pos = df_val.index.get_indexer(idx)
            yt = df_val.loc[idx, target_col].to_numpy(dtype=float)
            denom = max(float(np.sum(np.abs(yt))), 1e-6)
            best_alpha = best_global_alpha
            best_obj = float("inf")
            for alpha in np.linspace(0.15, 0.85, 29):
                cand = alpha * val_xgb_p50[pos] + (1.0 - alpha) * val_ts[pos]
                wape_frac = float(np.sum(np.abs(yt - cand))) / denom
                # L2 shrinkage penalty toward global hybrid weight
                obj = wape_frac + 0.03 * ((alpha - best_global_alpha) ** 2)
                if obj < best_obj:
                    best_obj = obj
                    best_alpha = float(round(alpha, 2))
            blend_weights[ing_id] = best_alpha

        horizon_model = HorizonHybridModel(
            horizon=horizon,
            target_col=target_col,
            ts_model=ts_model,
            xgb_model=xgb_model,
            blend_weights=blend_weights,
        )

        # Evaluate on both validation and holdout test (Dec 2025)
        eval_summary: dict[str, Any] = {
            "horizon": horizon,
            "target_col": target_col,
            "blend_weights_xgb": blend_weights,
            "top_xgb_features": xgb_model.top_feature_importances(10),
            "splits": {},
            "per_ingredient_test": [],
        }

        for split_name, split_df in [("val", df_val), ("test", df_test)]:
            if len(split_df) == 0:
                continue
            yt = split_df[target_col].to_numpy(dtype=float)
            naive = self._seasonal_naive_baseline(split_df, horizon)
            preds = horizon_model.predict(split_df)

            eval_summary["splits"][split_name] = {
                "samples": int(len(split_df)),
                "seasonal_naive": compute_metrics(yt, naive),
                "statistical_ts": compute_metrics(yt, preds["ts_p50"]),
                "global_xgboost": compute_metrics(yt, preds["xgb_p50"]),
                "hybrid_ensemble": compute_metrics(yt, preds["hybrid_p50"], preds["hybrid_p90"]),
            }

            if split_name == "test":
                for ing_id, idx in split_df.groupby("ingredient_id", sort=True).groups.items():
                    pos = split_df.index.get_indexer(idx)
                    yt_i = split_df.loc[idx, target_col].to_numpy(dtype=float)
                    ing_name = str(split_df.loc[idx, "ingredient_name"].iloc[0])
                    cat = str(split_df.loc[idx, "category"].iloc[0])
                    eval_summary["per_ingredient_test"].append(
                        {
                            "ingredient_id": ing_id,
                            "ingredient_name": ing_name,
                            "category": cat,
                            "xgb_weight": blend_weights.get(ing_id, 0.5),
                            "ts_weight": round(1.0 - blend_weights.get(ing_id, 0.5), 2),
                            "seasonal_naive": compute_metrics(yt_i, naive[pos]),
                            "statistical_ts": compute_metrics(yt_i, preds["ts_p50"][pos]),
                            "global_xgboost": compute_metrics(yt_i, preds["xgb_p50"][pos]),
                            "hybrid_ensemble": compute_metrics(
                                yt_i, preds["hybrid_p50"][pos], preds["hybrid_p90"][pos]
                            ),
                        }
                    )

        # Also refit final production models on full train+val (leaving blend weights tuned on val)
        # while keeping evaluation strictly honest from train->val->test above!
        full_fit_df = ready[ready["dataset_split"].isin(["train", "val"])].copy()
        ts_prod = PerSkuStatisticalModel(horizon=horizon).fit(full_fit_df, target_col)
        # Keep the validated xgb_model trained with early-stopping awareness on train/val
        prod_model = HorizonHybridModel(
            horizon=horizon,
            target_col=target_col,
            ts_model=ts_prod,
            xgb_model=xgb_model,
            blend_weights=blend_weights,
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
        latest_date = unified_df["date"].max()
        latest_rows = (
            unified_df[unified_df["date"] == latest_date]
            .sort_values("ingredient_id")
            .reset_index(drop=True)
            .copy()
        )
        p1 = self.models["next_1d"].predict(latest_rows)
        plt = self.models["lead_time"].predict(latest_rows)

        out = latest_rows[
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
        out["pred_next_1d_ts"] = np.round(p1["ts_p50"], 2)
        out["pred_next_1d_xgb"] = np.round(p1["xgb_p50"], 2)
        out["pred_next_1d_p50"] = np.round(p1["hybrid_p50"], 2)
        out["pred_next_1d_p90"] = np.round(p1["hybrid_p90"], 2)
        out["pred_lead_time_ts"] = np.round(plt["ts_p50"], 2)
        out["pred_lead_time_xgb"] = np.round(plt["xgb_p50"], 2)
        out["pred_lead_time_p50"] = np.round(plt["hybrid_p50"], 2)
        out["pred_lead_time_p90"] = np.round(plt["hybrid_p90"], 2)
        return out
