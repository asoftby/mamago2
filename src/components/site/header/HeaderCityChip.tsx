"use client";

import { CheckIcon } from "@/components/icons/solar";
import { useCity } from "@/contexts/CityContext";
import { usePublicCityOptions } from "@/lib/city/usePublicCityOptions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** City switching is off for now; turn on when more than one city is public. */
const CITY_SWITCH_ENABLED: boolean = false;

const CHIP_CLASS = "flex h-11 shrink-0 items-center rounded-full bg-[#F6F1E9] px-4 text-[15px] font-medium text-[#141210]";

/** Current city in the desktop header. */
export function HeaderCityChip() {
  const { citySlug, cityName, setCity } = useCity();
  const { cities } = usePublicCityOptions();
  const name = cities.find((city) => city.slug === citySlug)?.name ?? cityName;

  if (!CITY_SWITCH_ENABLED) return <span className={CHIP_CLASS}>{name}</span>;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Город: ${name}. Сменить`}
        className={`${CHIP_CLASS} outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]`}
      >
        {name}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-72 min-w-44 overflow-y-auto">
        {cities.map((city) => (
          <DropdownMenuItem key={city.slug} onSelect={() => setCity(city.slug)} className="justify-between gap-3">
            {city.name}
            {city.slug === citySlug && <CheckIcon className="h-4 w-4 text-[#EF8759]" aria-label="выбран" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
