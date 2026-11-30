import Graph from "./Graph";
import Subtitle from "../utils/Subtitle";
import { DownloadButton } from "../utils/DownloadButton";
import DataTable from "../utils/DataTable";
import { SimulationSubtitleType } from "../../utils/descriptions";
import { useSelector } from "react-redux";
import { useTranslation } from "next-i18next";
import {
  DataPoint,
  selectRawDataSimulation,
  selectSimulationUciThreshold,
} from "../../store/reducers/graphInfoSlice";

interface SimulationGraphProps {
  /** Type of simulation to display */
  type: SimulationSubtitleType;
}

/**
 * SimulationGraph Component
 * 
 * Displays a simulation graph with title, subtitle, and download functionality.
 * Renders different types of simulation data based on the provided type prop.
 * 
 * @param props - Component props
 * @param props.type - Type of simulation to display
 * @returns JSX element representing the simulation graph
 */
const SimulationGraph = ({ type }: SimulationGraphProps) => {
  const rawData = useSelector(selectRawDataSimulation(type)) as DataPoint[];
  const uciThreshold = useSelector(selectSimulationUciThreshold);
  const { t } = useTranslation("common");
  const titleKey = `${type}-simulation`;
  const showDemand = type === "uci" && rawData.some(point => point.demand != null);
  const rows = showDemand ? rawData.map(point => ({
    ...point,
    waiting: point.demand != null && point.value != null ? point.demand - point.value : undefined,
  })) : rawData;
  const columns = showDemand ? [
    { key: "value", label: t("icu-occupied") },
    { key: "demand", label: t("icu-demand") },
    { key: "waiting", label: t("icu-waiting") },
  ] : undefined;

  return (
    <div className="rounded-lg overflow-hidden shadow-lg bg-white p-3 md:p-6 flex flex-col border border-gray-theme text-black h-fit">
      <div className="border-b-2 md:mb-2 flex justify-between items-center pb-4">
        <h2 className="text-lg md:text-2xl font-bold">{t(titleKey)}</h2>
        <DownloadButton page="simulation" type={type} data={rows} />
      </div>
      <Subtitle page="simulation" type={type} />
      <Graph type={type} data={rawData} uciThreshold={type === "uci" ? uciThreshold : undefined} />
      <DataTable title={t(titleKey)} data={rows} columns={columns} sampleEvery={showDemand ? 1 : undefined} />
    </div>
  );
};

export default SimulationGraph;
