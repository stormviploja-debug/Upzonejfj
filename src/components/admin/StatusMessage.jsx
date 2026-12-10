export default function StatusMessage({ status }) {
  if (!status) return null;
  return (
    <p
      role="status"
      className={`rounded-md border px-3 py-2 text-sm ${
        status.ok ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : 'border-red-500/40 bg-red-500/10 text-red-200'
      }`}
    >
      {status.msg}
    </p>
  );
}
