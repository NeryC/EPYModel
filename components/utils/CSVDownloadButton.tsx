import { memo, useCallback } from "react";
import { saveAs } from "file-saver";
import { DataPoint } from "../../store/reducers/graphInfoSlice";

interface CSVDownloadButtonProps {
  type: string;
  data: DataPoint[];
}

const csvHeaders = (type: string) => [
  { label: "day", key: "day" },
  { label: type, key: "value" },
];

const CSVDownloadButton = memo(({ type, data }: CSVDownloadButtonProps) => {
  const downloadCSV = useCallback(() => {
    if (!data) return;
    
    const headers = csvHeaders(type);
    if (type === "hospitalized" && data.some(point => point.ward != null)) {
      headers.push({ label: "ward", key: "ward" }, { label: "waiting", key: "waiting" });
    }
    if (type === "uci" && data.some(point => point.demand != null)) {
      headers.push({ label: "demand", key: "demand" }, { label: "waiting", key: "waiting" });
    }
    const csvContent = [
      headers.map(h => h.label).join(','),
      ...data.map(row => 
        headers.map(h => row[h.key as keyof DataPoint]).join(',')
      )
    ].join('\n');
    
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    saveAs(blob, `${type}.csv`);
  }, [data, type]);

  return (
    <li role="none">
      <button
        type="button"
        role="menuitem"
        className="block w-full text-left px-5 md:px-4 py-3 md:py-2 hover:bg-blue-100"
        onClick={downloadCSV}
      >
        csv
      </button>
    </li>
  );
});

CSVDownloadButton.displayName = "CSVDownloadButton";

export default CSVDownloadButton;
