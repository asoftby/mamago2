import { listParserKeys } from "@/server/modules/import/parsers/registry";
import { ParserDebugClient } from "./_components/ParserDebugClient";

export const dynamic = "force-dynamic";

export default function ParserDebugPage() {
  const parserKeys = listParserKeys();
  const rawSamples: Record<string, unknown> = {};

  return (
    <div className="p-4 sm:p-6 max-w-4xl">
      <div className="mb-6">
        <h1 className="t-page text-gray-900">Parser Debug</h1>
      </div>
      <ParserDebugClient parserKeys={parserKeys} rawSamples={rawSamples} />
    </div>
  );
}
