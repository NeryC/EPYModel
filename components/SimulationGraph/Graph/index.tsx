import * as d3 from "d3";
import { useRef, useEffect, useId, useMemo } from "react";
import { useTranslation } from "next-i18next";
import { drawLines } from "./utils";
import {
  basicDeclareLineD3,
  formatAxisValue,
  useCreateScale,
  useGetDomain,
} from "../../utils";
import useDimensions from "../../../hooks/useDimensions";
import SimulationTooltip from "../SimulationTooltip";

const Graph = ({
  type,
  data,
  uciThreshold,
}: {
  type: string;
  data: any[];
  uciThreshold?: number | null;
}) => {
  const { t, i18n } = useTranslation("common");
  const isIcu = type === "uci";
  const peakDemand = isIcu ? d3.max(data, point => point.demand as number | undefined) : undefined;
  const svgChartRef = useRef<SVGSVGElement | null>(null);
  const yAxisRef = useRef<SVGGElement | null>(null);
  const xAxisRef = useRef<SVGGElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dayField = "day";
  const valueField = "value";

  const clip = useId();

  const { svgWidth, svgHeight, width, height, left, top, right, bottom } =
    useDimensions(containerRef, 300);

  const svgChart = d3.select<SVGSVGElement, unknown>(svgChartRef.current!);
  const yAxisGroup = d3.select<SVGGElement, unknown>(yAxisRef.current!);
  const xAxisGroup = d3.select<SVGGElement, unknown>(xAxisRef.current!);

  // Eje Y desde 0 y con valores reales (sin dividir por 1000): así una subida
  // de 18,5k a 24,5k no se ve como una explosión y las series chicas (UCI)
  // no quedan con marcas 0.05, 0.1… El dominio se redondea con nice().
  const yDataDomain = useGetDomain({
    data,
    field: valueField,
    includeZero: true,
  });
  const yDomain = useMemo(
    () => {
      const domain = isIcu
        ? [0, Math.max(yDataDomain[1], peakDemand ?? 0) * 1.06]
        : yDataDomain;
      return d3.scaleLinear().domain(domain).nice().domain() as [number, number];
    },
    [isIcu, peakDemand, yDataDomain],
  );
  const yScale = useCreateScale({
    range: [height - bottom, 0],
    domain: yDomain,
    scaleType: "Linear",
    size: height,
  });
  const xDomain = useGetDomain({
    data,
    field: dayField,
  });
  const xScale = useCreateScale({
    range: [0, width - right],
    domain: xDomain,
    scaleType: "Linear",
    size: width,
  });

  const baseLineData = {
    xField: dayField,
    isSmooth: false,
  };

  const dataLine = basicDeclareLineD3(baseLineData, valueField);

  useEffect(() => {
    xAxisGroup.call(
      d3
        .axisBottom(xScale)
        // .ticks(5)
        .tickSize(-(height - bottom)),
    );
    yAxisGroup.call(
      d3
        .axisLeft(yScale)
        .ticks(5)
        .tickFormat(formatAxisValue)
        .tickSize(-(width - right)),
    );
    drawLines(
      dataLine,
      svgChart,
      xScale,
      yScale,
      data,
      xAxisGroup,
      yAxisGroup,
    );
  }, [
    bottom,
    data,
    dataLine,
    height,
    right,
    svgChart,
    type,
    width,
    xAxisGroup,
    xScale,
    yAxisGroup,
    yScale,
  ]);

  return (
    <div className="w-full relative" ref={containerRef}>
      {isIcu && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-700">
          <span>
            <span aria-hidden="true" className="mr-1 inline-block w-4 align-middle border-t-2 border-blue-700" />
            {t("icu-occupied")}
          </span>
          {peakDemand !== undefined && (
            <span>
              <span aria-hidden="true" className="mr-1 inline-block w-4 align-middle border-t-2 border-dashed border-amber-700" />
              {t("icu-demand")}
            </span>
          )}
          {uciThreshold != null && (
            <span>
              <span aria-hidden="true" className="mr-1 inline-block w-4 align-middle border-t border-dashed border-slate-500" />
              {t("icu-capacity", { beds: uciThreshold.toLocaleString(i18n.language) })}
            </span>
          )}
        </div>
      )}
      <svg
        id={type}
        width={svgWidth}
        height={svgHeight}
        ref={svgChartRef}
        role="img"
        aria-labelledby={`${type}-sim-title`}
        aria-describedby={`${type}-sim-desc`}
      >
        <title id={`${type}-sim-title`}>{t(`${type}-simulation`)}</title>
        <desc id={`${type}-sim-desc`}>{t(type === "hospitalized" ? "ward-description" : `${type}-subtitle`)}</desc>
        <g id="elements" transform={`translate(${left},${top})`}>
          {width > 0 && (
            <clipPath id={clip}>
              <rect
                x={0}
                y={0}
                width={width - right}
                height={height - (bottom - 5)}
              />
            </clipPath>
          )}
          <g id="YAxis" ref={yAxisRef} />
          <g
            id="XAxis"
            ref={xAxisRef}
            transform={`translate(0,${height - bottom})`}
          />
          {isIcu && (
            <text x={(width - right) / 2} y={height - 1} textAnchor="middle" fontSize={11} fill="#4b5563">
              {t("day")}
            </text>
          )}

          {uciThreshold != null && yScale(uciThreshold) >= 0 && (
            <line
              x1={0}
              x2={width - right}
              y1={yScale(uciThreshold)}
              y2={yScale(uciThreshold)}
              stroke="#64748b"
              strokeWidth={1.5}
              strokeDasharray="6 3"
              opacity={0.8}
            />
          )}
          <g id="Lines" clipPath={`url(#${clip})`}>
            {peakDemand !== undefined && (
              <path
                className="icu-demand"
                d={basicDeclareLineD3(baseLineData, "demand")(xScale, yScale)(data) ?? undefined}
                stroke="#b45309" strokeWidth={2} strokeDasharray="5 3" fill="none"
              />
            )}
            <path className="simulation-value" stroke={isIcu ? "#1d4ed8" : "blue"} strokeWidth={2} fill="none" />
          </g>

          <SimulationTooltip
            xScale={xScale}
            yScale={yScale}
            width={width}
            height={height}
            data={data}
          />
        </g>
      </svg>
    </div>
  );
};

export default Graph;
