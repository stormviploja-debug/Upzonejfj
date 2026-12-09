import SettingsForm from '../../components/admin/SettingsForm.jsx';

const fields = [
  { name: 'discordUrl', label: 'Convite do Discord', type: 'url', placeholder: 'https://discord.gg/seu-convite', help: 'Usado em todos os botões "Entrar no Discord".' },
  { name: 'mapPlayUrl', label: 'Link para jogar / acessar o mapa', type: 'url', placeholder: 'https://...', help: 'Se ficar vazio, o botão da página Mapa leva ao Discord.' },
  { name: 'contactEmail', label: 'E-mail de contato', type: 'email' },
  { name: 'socialLinks', label: 'Redes sociais', type: 'pairs', keys: ['label', 'url'], rows: 4, help: 'Uma por linha, no formato: Nome | https://link' },
];

export default function LinksAdmin() {
  return <SettingsForm title="Links" subtitle="Convites e redes usados em todo o site." fields={fields} />;
}
