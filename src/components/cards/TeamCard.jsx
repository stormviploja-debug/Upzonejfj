import SmartImage from '../ui/SmartImage.jsx';
import { initials } from '../../lib/format.js';
import { safeUrl } from '../../lib/safeUrl.js';

export default function TeamCard({ member }) {
  const hasAvatar = Boolean(safeUrl(member.avatar));
  return (
    <article className="panel panel-hover relative overflow-hidden p-6 text-center">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand-400 to-transparent" aria-hidden="true" />
      <div className="mx-auto h-24 w-24 overflow-hidden rounded-full border border-brand-400/50 shadow-neon">
        {hasAvatar ? (
          <SmartImage src={member.avatar} alt={`Avatar de ${member.name}`} ratio="aspect-square" />
        ) : (
          <div className="grid h-full w-full place-items-center bg-gradient-to-br from-brand-800 to-ink-800 font-display text-2xl font-bold text-silver-100" aria-hidden="true">
            {initials(member.name)}
          </div>
        )}
      </div>
      <h3 className="mt-4 text-lg font-bold">{member.name}</h3>
      <p className="mt-1 text-sm font-semibold text-brand-300">{member.role}</p>
      {member.bio && <p className="mt-3 text-sm text-silver-300">{member.bio}</p>}
      {member.discord && <p className="mt-3 text-xs text-silver-400">Discord: {member.discord}</p>}
    </article>
  );
}
