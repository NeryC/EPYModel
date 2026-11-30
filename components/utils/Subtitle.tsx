import { memo } from "react";
import { useTranslation } from "next-i18next";
import {
  MainSubtitleType,
  SimulationSubtitleType,
} from "../../utils/descriptions";

type SubtitleProps =
  | {
      page: "main";
      type: MainSubtitleType;
    }
  | {
      page: "simulation";
      type: SimulationSubtitleType;
    };

const Subtitle = memo(function Subtitle({ type, page }: SubtitleProps) {
  const { t } = useTranslation("common");

  return (
    <p className="whitespace-pre-line pt-1 text-sm md:text-base text-text-secondary font-normal leading-snug">
      {t(page === "simulation" && type === "hospitalized" ? "ward-description" : `${type}-subtitle`)}
    </p>
  );
});

export default Subtitle;
