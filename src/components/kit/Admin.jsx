import { Btn } from './Kit.jsx';

export function Pager({ page, size, total, onPage }) {
  const pages = Math.max(1, Math.ceil((total || 0) / size));
  return (
    <div className="mt-3 flex items-center justify-between text-sm text-silver-300">
      <span>{total ?? 0} registro(s)</span>
      <div className="flex items-center gap-2">
        <Btn variant="ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>Anterior</Btn>
        <span>{page}/{pages}</span>
        <Btn variant="ghost" disabled={page >= pages} onClick={() => onPage(page + 1)}>Próxima</Btn>
      </div>
    </div>
  );
}
export const Th = ({ children }) => <th className="whitespace-nowrap px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-silver-400">{children}</th>;
export const Td = ({ children, className = '' }) => <td className={`px-3 py-2.5 align-top ${className}`}>{children}</td>;
export const TableWrap = ({ children }) => <div className="panel overflow-x-auto"><table className="min-w-full text-sm">{children}</table></div>;
export const H1 = ({ children }) => <h1 className="mb-5 text-2xl font-bold">{children}</h1>;
