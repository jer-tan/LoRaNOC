import { getSensorReadings } from "@/lib/formatters/sensors";

export function CurrentReadings({ payload }: { payload: unknown }) {
  const readings = getSensorReadings(payload);
  if (readings.length === 0) {
    return <div className="panel" style={{ padding: 16 }}><span className="text-muted">The latest uplink has no decoded sensor values.</span></div>;
  }

  return (
    <div className="readings-grid">
      {readings.map((reading) => (
        <div className={`reading-card${reading.valid === false ? " invalid" : ""}`} key={reading.key}>
          <div className="reading-label">{reading.label}</div>
          <div className="reading-value mono">
            {reading.formattedValue}
            {reading.unit ? <span className="reading-unit">{reading.unit}</span> : null}
          </div>
        </div>
      ))}
    </div>
  );
}
