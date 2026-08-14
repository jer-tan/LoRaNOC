export default function MonitorLoading() {
  return <div><div className="skeleton" style={{ width: 220, height: 32, marginBottom: 22 }} /><div className="stats-strip panel">{Array.from({ length: 4 }, (_, index) => <div className="metric" key={index}><div className="skeleton" style={{ width: "45%", height: 10 }} /><div className="skeleton" style={{ width: "70%", height: 24, marginTop: 14 }} /></div>)}</div><div className="panel skeleton" style={{ height: 420 }} /></div>;
}
