"use client";

import { StepHeading, STEP_SECTION_TITLE, stepChipClass } from "../StepHeading";
import type { BirthdayBuilderWithGate } from "../../hooks/useBirthdayBuilderWithGate";
import type { BirthdayAgeSignalsState } from "../../hooks/useBirthdayAgeSignals";
import type { BirthdayGuestsGroup } from "../../../types/birthday";
import { PartyForChildSection } from "../PartyForChildSection";
import { PARTY_THEME_LABELS } from "../../lib/themeInterestMatch";

const GUESTS_OPTIONS: { value: BirthdayGuestsGroup; label: string }[] = [
  { value: "up5", label: "до 5" },
  { value: "5-10", label: "6–10" },
  { value: "10-15", label: "11–15" },
  { value: "15plus", label: "16 и больше" },
];

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className={stepChipClass(active)}>
      {children}
    </button>
  );
}

interface Props {
  builder: BirthdayBuilderWithGate;
  ageSignals: BirthdayAgeSignalsState;
}

export function StepWho({ builder, ageSignals }: Props) {
  const { state, setBasics } = builder;
  const { guestsGroup, theme } = state.quiz;

  return (
    <div>
      <StepHeading title="Кто именинник?" lead="Выберите человека и интересы — мы учтём их при подборе." />

      <div style={{ marginTop: 24, maxWidth: 560 }}>
        <PartyForChildSection builder={builder} ageSignals={ageSignals} />
      </div>

      <div style={{ marginTop: 28 }}>
        <span className={STEP_SECTION_TITLE}>Сколько детей придёт</span>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {GUESTS_OPTIONS.map((guestOption) => (
            <Chip
              key={guestOption.value}
              active={guestsGroup === guestOption.value}
              onClick={() => setBasics({ guestsGroup: guestOption.value })}
            >
              {guestOption.label} детей
            </Chip>
          ))}
        </div>
      </div>

      <div style={{ marginTop: 28 }}>
        <span className={STEP_SECTION_TITLE}>Тематика</span>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {PARTY_THEME_LABELS.map(([value, label]) => (
            <Chip key={value} active={theme === value} onClick={() => setBasics({ theme: value, themeSelectionSource: "manual" })}>
              {label}
            </Chip>
          ))}
        </div>
      </div>

    </div>
  );
}
