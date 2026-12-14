/** Serializes explicit writes with media mutations, even before React re-renders. */
export function createPlaceWizardOperationGate(onMediaBusy: (busy: boolean) => void) {
  let saving = false;
  let mediaCount = 0;
  return {
    isBusy: () => saving || mediaCount > 0,
    beginSave() {
      if (saving || mediaCount > 0) return false;
      saving = true;
      return true;
    },
    endSave() { saving = false; },
    beginMedia(): (() => void) | null {
      if (saving) return null;
      mediaCount++;
      onMediaBusy(true);
      let active = true;
      return () => {
        if (!active) return;
        active = false;
        mediaCount--;
        onMediaBusy(mediaCount > 0);
      };
    },
  };
}

export type BeginPlaceMediaOperation = () => (() => void) | null;
