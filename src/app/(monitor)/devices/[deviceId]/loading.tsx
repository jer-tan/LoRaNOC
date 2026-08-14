export default function DeviceLoading() {
  return <div><div className="skeleton" style={{ width: 260, height: 34, marginBottom: 24 }} /><div className="skeleton" style={{ height: 120, marginBottom: 24 }} /><div className="readings-grid">{Array.from({ length: 4 }, (_, index) => <div className="skeleton" style={{ height: 92 }} key={index} />)}</div></div>;
}
