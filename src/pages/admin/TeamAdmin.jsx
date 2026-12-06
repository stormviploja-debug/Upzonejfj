import ListEditor from '../../components/admin/ListEditor.jsx';

const fields = [
  { name: 'name', label: 'Nome', required: true },
  { name: 'role', label: 'Cargo', placeholder: 'Administrador' },
  { name: 'bio', label: 'Apresentação curta', type: 'textarea', rows: 3 },
  { name: 'avatar', label: 'Avatar', type: 'image', help: 'Sem avatar, o site mostra as iniciais do nome.' },
  { name: 'discord', label: 'Usuário no Discord (opcional)' },
];

export default function TeamAdmin() {
  return (
    <ListEditor
      contentKey="team"
      title="Equipe"
      subtitle="Quem aparece na página Equipe, na ordem da lista."
      addLabel="Novo membro"
      fields={fields}
      newItem={() => ({ name: 'Novo membro', role: 'Moderador', bio: '', avatar: '', discord: '' })}
      itemLabel={(m) => m.name}
      itemSub={(m) => m.role}
    />
  );
}
