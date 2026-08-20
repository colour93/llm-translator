const count = Number(process.argv[2] ?? 5000);
const output = process.argv[3] ?? "fixtures/dialogue.large.json";

if (!Number.isInteger(count) || count < 1) {
  throw new Error("Entry count must be a positive integer");
}

const speakers = ["captain", "engineer", "merchant", "archivist"];
const entries = Array.from({ length: count }, (_, index) => ({
  id: `line-${String(index + 1).padStart(5, "0")}`,
  source:
    index % 11 === 0
      ? `Captain, reactor {coreId} is at ${index % 100}% — confirm <b>status</b>.`
      : `Dialogue line ${index + 1}: the tide changes before dawn.`,
  speaker: speakers[index % speakers.length],
  chapter: `chapter-${Math.floor(index / 1000) + 1}`,
  scene: `scene-${Math.floor(index / 50) + 1}`,
  metadata: { block: `dialogue-${Math.floor(index / 10) + 1}` },
}));

await Bun.write(
  output,
  `${JSON.stringify({ metadata: { generated: true, entryCount: count }, entries }, null, 2)}\n`,
);
process.stdout.write(`Generated ${count} entries at ${output}\n`);
