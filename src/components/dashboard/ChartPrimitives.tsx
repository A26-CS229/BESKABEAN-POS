'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { HelpCircle } from 'lucide-react';

export interface InfoTooltipProps {
  label: string;
  content: string;
  align?: 'left' | 'right';
  dark?: boolean;
}

export function InfoTooltip({
  label,
  content,
  align = 'right',
  dark = false,
}: InfoTooltipProps) {
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const tooltipId = useId();

  const isOpen = pinned || hovered || focused;

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPinned(false);
        setHovered(false);
        setFocused(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPinned(false);
        setHovered(false);
        setFocused(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    const el = popoverRef.current;
    if (!isOpen || !el) return;
    el.style.transform = '';
    const rect = el.getBoundingClientRect();
    const margin = 12;
    let delta = 0;
    if (rect.right > window.innerWidth - margin) {
      delta = window.innerWidth - margin - rect.right;
    } else if (rect.left < margin) {
      delta = margin - rect.left;
    }
    if (delta !== 0) {
      el.style.transform = `translateX(${Math.round(delta)}px)`;
    }
  }, [isOpen, align]);

  const handleToggleClick = () => {
    if (pinned) {
      setPinned(false);
      setHovered(false);
      setFocused(false);
    } else {
      setPinned(true);
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative inline-flex shrink-0"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onBlur={(e) => {
        if (!containerRef.current?.contains(e.relatedTarget as Node)) {
          setFocused(false);
        }
      }}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={isOpen}
        aria-describedby={isOpen ? tooltipId : undefined}
        onClick={handleToggleClick}
        onFocus={() => setFocused(true)}
        className={`group inline-flex min-h-[44px] min-w-[44px] h-11 w-11 cursor-pointer items-center justify-center rounded-xl transition motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 ${
          dark
            ? 'focus-visible:outline-highlight'
            : 'focus-visible:outline-accent'
        }`}
      >
        <span
          className={`inline-flex h-7 w-7 items-center justify-center rounded-full border transition motion-reduce:transition-none ${
            dark
              ? isOpen
<<<<<<< Updated upstream
                ? 'border-status-warning-border bg-coffee-hover text-brand-highlight'
                : 'border-ink-secondary bg-coffee-hover text-canvas group-hover:border-status-warning-border group-hover:bg-coffee-hover group-hover:text-brand-highlight'
=======
                ? 'border-status-warning-border bg-coffee-hover text-highlight'
                : 'border-ink-secondary bg-coffee-hover text-canvas group-hover:border-status-warning-border group-hover:bg-coffee-hover group-hover:text-highlight'
>>>>>>> Stashed changes
              : isOpen
                ? 'border-coffee bg-status-warning-bg text-ink'
                : 'border-line-strong bg-canvas text-ink-secondary group-hover:border-coffee group-hover:bg-status-warning-bg group-hover:text-ink'
          }`}
        >
          <HelpCircle className="h-4 w-4" aria-hidden="true" />
        </span>
      </button>

      {isOpen && (
        <div
          ref={popoverRef}
          className={`absolute top-full z-40 pt-1.5 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div
            id={tooltipId}
            role="tooltip"
            className={`w-72 sm:w-80 max-w-[calc(100vw-2rem)] rounded-xl border p-4 text-sm leading-relaxed shadow-lg ${
              dark
                ? 'border-ink-secondary bg-coffee-hover text-canvas'
                : 'border-line-strong bg-white text-ink'
            }`}
          >
            {content}
          </div>
        </div>
      )}
    </div>
  );
}

export interface DonutSlice {
  id: string;
  label: string;
  value: number;
  sharePct: number;
  color: string;
  formattedValue: string;
}

export interface DonutChartProps {
  slices: DonutSlice[];
  size?: number;
  strokeWidth?: number;
  centerPrimary: string;
  centerSecondary: string;
  ariaLabel: string;
  activeId?: string | null;
  onHoverChange?: (id: string | null) => void;
  onSelectSlice?: (id: string) => void;
  dark?: boolean;
  compactCenter?: boolean;
}

export function DonutChart({
  slices,
  size = 200,
  strokeWidth = 26,
  centerPrimary,
  centerSecondary,
  ariaLabel,
  activeId = null,
  onHoverChange,
  onSelectSlice,
  dark = false,
  compactCenter = false,
}: DonutChartProps) {
  const radius = Math.max(1, (size - strokeWidth - 10) / 2);
  const circumference = 2 * Math.PI * radius;
  const total = slices.reduce(
    (sum, s) => sum + Math.max(0, Number.isFinite(s.value) ? s.value : 0),
    0
  );
  const nonZeroCount = slices.filter((s) => Number.isFinite(s.value) && s.value > 0).length;
  const isInteractive = Boolean(onSelectSlice || onHoverChange);

  let cumulativeFraction = 0;

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role={isInteractive ? 'group' : 'img'}
        aria-label={ariaLabel}
        className="-rotate-90 overflow-visible"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={dark ? 'rgba(255,255,255,0.14)' : '#F5F1E8'}
          strokeWidth={strokeWidth}
        />

        {total > 0 &&
          slices.map((slice) => {
            const safeVal = Number.isFinite(slice.value) ? Math.max(0, slice.value) : 0;
            const fraction = safeVal / total;
            if (fraction <= 0) return null;

            const rawLen = fraction * circumference;
            const gap = nonZeroCount > 1 ? 2.5 : 0;
            const dashLen = nonZeroCount === 1 ? circumference : Math.max(2, rawLen - gap);
            const dashOffset = -cumulativeFraction * circumference;
            cumulativeFraction += fraction;

            const isActive = activeId === slice.id;
            const isDimmed = activeId !== null && activeId !== slice.id;
            const safeSharePct = Number.isFinite(slice.sharePct) ? slice.sharePct : 0;

            return (
              <circle
                key={slice.id}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeWidth={isActive ? strokeWidth + 4 : strokeWidth}
                strokeDasharray={`${dashLen} ${circumference}`}
                strokeDashoffset={dashOffset}
                strokeLinecap="butt"
                tabIndex={isInteractive ? 0 : undefined}
                role={onSelectSlice ? 'button' : isInteractive ? 'img' : undefined}
                aria-pressed={onSelectSlice ? isActive : undefined}
                aria-label={`${slice.label}: ${slice.formattedValue} (${safeSharePct.toFixed(1)}%)`}
                className={`transition-all duration-200 motion-reduce:transition-none focus-visible:outline-2 ${
                  dark ? 'focus-visible:outline-highlight' : 'focus-visible:outline-accent'
                } ${isInteractive ? 'cursor-pointer' : ''} ${
                  isDimmed ? 'opacity-45' : 'opacity-100'
                }`}
                onMouseEnter={() => onHoverChange?.(slice.id)}
                onMouseLeave={() => onHoverChange?.(null)}
                onFocus={() => onHoverChange?.(slice.id)}
                onBlur={() => onHoverChange?.(null)}
                onClick={() => onSelectSlice?.(slice.id)}
                onKeyDown={(e) => {
                  if (onSelectSlice && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onSelectSlice(slice.id);
                  }
                }}
              />
            );
          })}
      </svg>

      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-3">
        <span
          className={`font-bold tracking-tight tabular-nums leading-none ${
            compactCenter ? 'text-xl' : 'text-2xl sm:text-3xl'
          } ${dark ? 'text-white' : 'text-ink'}`}
        >
          {centerPrimary}
        </span>
        <span
          className={`mt-1.5 font-semibold leading-snug ${
            compactCenter ? 'text-xs max-w-[96px]' : 'text-xs sm:text-sm max-w-[136px]'
          } truncate ${dark ? 'text-canvas' : 'text-ink-secondary'}`}
        >
          {centerSecondary}
        </span>
      </div>
    </div>
  );
}

export interface SectionCardHeaderProps {
  title: string;
  subtitle?: React.ReactNode;
  tooltipLabel?: string;
  tooltipContent?: string;
  tooltipAlign?: 'left' | 'right';
  actions?: React.ReactNode;
  as?: 'h2' | 'h3';
  dark?: boolean;
  bordered?: boolean;
  className?: string;
}

export function SectionCardHeader({
  title,
  subtitle,
  tooltipLabel,
  tooltipContent,
  tooltipAlign = 'right',
  actions,
  as = 'h3',
  dark = false,
  bordered = false,
  className = '',
}: SectionCardHeaderProps) {
  const HeadingTag = as;
  const hasTooltip = Boolean(tooltipLabel && tooltipContent);

  const borderClass = bordered
    ? dark
      ? 'pb-4 border-b border-coffee-hover'
      : 'pb-4 border-b border-line'
    : '';

  const titleClass = `text-lg sm:text-xl font-bold tracking-tight ${
    dark ? 'text-white' : 'text-ink'
  }`;

  const subtitleClass = `mt-1 leading-relaxed ${
    dark ? 'text-sm text-highlight' : 'text-sm sm:text-base text-ink-muted'
  }`;

  const tooltipNode =
    hasTooltip && tooltipLabel && tooltipContent ? (
      <InfoTooltip
        label={tooltipLabel}
        content={tooltipContent}
        align={tooltipAlign}
        dark={dark}
      />
    ) : null;

  if (actions) {
    return (
      <div
        className={`flex flex-col lg:flex-row lg:items-start justify-between gap-3 sm:gap-4 ${borderClass} ${className}`.trim()}
      >
        <div className="flex items-start justify-between lg:justify-start gap-1.5 min-w-0">
          <div className="min-w-0">
            <HeadingTag className={titleClass}>{title}</HeadingTag>
            {subtitle && <p className={subtitleClass}>{subtitle}</p>}
          </div>
          {tooltipNode}
        </div>
        <div className="shrink-0">{actions}</div>
      </div>
    );
  }

  return (
    <div
      className={`flex items-start justify-between gap-2 sm:gap-3 ${borderClass} ${className}`.trim()}
    >
      <div className="min-w-0">
        <HeadingTag className={titleClass}>{title}</HeadingTag>
        {subtitle && <p className={subtitleClass}>{subtitle}</p>}
      </div>
      {tooltipNode}
    </div>
  );
}

export interface HorizontalMetricSegment {
  id: string;
  valuePct: number;
  className: string;
  label?: string;
}

export interface HorizontalMetricBarProps {
  valuePct?: number;
  barClassName?: string;
  trackClassName?: string;
  heightClassName?: string;
  markerPct?: number;
  markerClassName?: string;
  secondaryMarkerPct?: number;
  secondaryMarkerClassName?: string;
  segments?: HorizontalMetricSegment[];
  ariaLabel?: string;
  className?: string;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

export function HorizontalMetricBar({
  valuePct,
  barClassName = 'bg-coffee',
  trackClassName = 'bg-surface-muted border border-line/80',
  heightClassName = 'h-2.5',
  markerPct,
  markerClassName = 'border-l-2 border-dashed border-coffee',
  secondaryMarkerPct,
  secondaryMarkerClassName = 'border-l border-line-strong',
  segments,
  ariaLabel,
  className = '',
}: HorizontalMetricBarProps) {
  const hasSegments = Array.isArray(segments) && segments.length > 0;
  const resolvedValuePct = clampPct(valuePct ?? (hasSegments ? 100 : 0));
  const hasMarkers = markerPct !== undefined || secondaryMarkerPct !== undefined;

  const accessibilityProps = ariaLabel
    ? { role: 'img' as const, 'aria-label': ariaLabel }
    : { 'aria-hidden': true as const };

  return (
    <div
      {...accessibilityProps}
      className={`relative w-full ${hasMarkers ? 'flex items-center py-1.5' : ''} ${className}`.trim()}
    >
      <div
        className={`relative w-full overflow-hidden rounded-full ${heightClassName} ${trackClassName}`.trim()}
      >
        {hasSegments ? (
          <div
            className="h-full flex overflow-hidden rounded-full transition-all duration-300 motion-reduce:transition-none"
            style={{ width: `${resolvedValuePct}%` }}
          >
            {segments.map((segment) => {
              const segPct = clampPct(segment.valuePct);
              if (segPct <= 0) return null;
              return (
                <div
                  key={segment.id}
                  title={segment.label}
                  className={`h-full transition-all duration-300 motion-reduce:transition-none ${segment.className}`.trim()}
                  style={{ width: `${segPct}%` }}
                />
              );
            })}
          </div>
        ) : (
          resolvedValuePct > 0 && (
            <div
              className={`h-full rounded-full transition-all duration-300 motion-reduce:transition-none ${barClassName}`.trim()}
              style={{ width: `${resolvedValuePct}%` }}
            />
          )
        )}
      </div>

      {secondaryMarkerPct !== undefined && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-0 bottom-0 z-10 ${secondaryMarkerClassName}`.trim()}
          style={{ left: `${clampPct(secondaryMarkerPct)}%` }}
        />
      )}

      {markerPct !== undefined && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-0 bottom-0 z-20 ${markerClassName}`.trim()}
          style={{ left: `${clampPct(markerPct)}%` }}
        />
      )}
    </div>
  );
}
