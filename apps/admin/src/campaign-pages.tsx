import { useState, type FormEvent } from 'react';
import { banners, promos, push } from './design-data';
import { rubles, type Banner, type Campaign } from './data';
import type { PageTools } from './core-pages';
import { Badge, Button, Chips, Drawer, Empty, Field, Input, Notice, PageHeading, Segmented, Switch, Table, type Column } from './ui';

function FormActions({ onClose, action }: { onClose: () => void; action: string }) {
  return <div className="dialog-footer"><Button onClick={onClose}>Отмена</Button><Button type="submit" variant="primary">{action}</Button></div>;
}

function PromoForm({ current, save, onClose }: { current: string[] | null; save: (row: string[]) => string | undefined; onClose: () => void }) {
  const discount = current?.[1] ?? '';
  const [type, setType] = useState(discount && !discount.includes('%') ? 'Сумма в рублях' : 'Процент');
  const [first, setFirst] = useState(current?.[5] === 'да');
  const [friends, setFriends] = useState(current?.[6] === 'да');
  const [error, setError] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const code = String(form.get('code')).trim().toUpperCase();
    const amount = Number(form.get('size'));
    const limit = Number(form.get('limit'));
    const discountLabel = type === 'Процент'
      ? `−${amount}%${limit > 0 ? ', до ' + rubles(limit) : ''}` : '−' + rubles(amount);
    const maxUses = Number(form.get('total'));
    const count = current?.[2].split(' из ')[0] ?? '0';
    const used = maxUses ? `${count} из ${new Intl.NumberFormat('ru-RU').format(maxUses)}` : count;
    setError(save([code, discountLabel, used, String(form.get('period')).trim() || 'без срока', current?.[4] ?? 'Запланирован',
      first ? 'да' : 'нет', friends ? 'да' : 'нет', String(form.get('per-user') ?? '1')]) ?? '');
  }
  return <Drawer title={current ? 'Редактировать промокод · демо' : 'Новый промокод · демо'} onClose={onClose}>
    <form className="drawer-form" onSubmit={submit}>
      <div className="form-stack">
        <Input label="Код" name="code" placeholder="NEWYEAR" pattern="[A-Za-z0-9]+" maxLength={24} defaultValue={current?.[0]}
          hint="Латиница и цифры, вводят при оплате" error={error} onChange={() => setError('')} required />
        <div className="field"><span className="field-label">Вид скидки</span>
          <Segmented options={['Процент', 'Сумма в рублях']} value={type} onChange={setType} label="Вид скидки" equal />
        </div>
        <div className="form-grid">
          <Input label="Размер" name="size" type="number" min={1} max={type === 'Процент' ? 100 : 100_000}
            unit={type === 'Процент' ? '%' : '₽'} defaultValue={discount.match(/\d+/)?.[0] ?? 20} required />
          <Input label="Не больше" name="limit" type="number" min={0} defaultValue={discount.match(/до (\d+)/)?.[1] ?? 400}
            unit="₽" disabled={type !== 'Процент'} />
          <Input label="Всего использований" name="total" type="number" min={1}
            defaultValue={current ? current[2].split(' из ')[1]?.replace(/\s/g, '') : 1000} />
          <Input label="На одного" name="per-user" type="number" min={1} defaultValue={current?.[7] ?? 1} />
        </div>
        <Input label="Действует" name="period" defaultValue={current?.[3]} placeholder="25 дек — 10 янв" />
        <SwitchField label="Только на первую покупку" hint="Для новых пользователей" checked={first} onChange={setFirst} />
        <SwitchField label="Можно вместе со скидкой другу" hint="Выключено: берём бо́льшую из двух скидок" checked={friends} onChange={setFriends} />
      </div>
      <FormActions onClose={onClose} action={current ? 'Сохранить' : 'Создать промокод'} />
    </form>
  </Drawer>;
}

function SwitchField({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <div className="row-between"><div><p>{label}</p><small className="muted">{hint}</small></div>
    <Switch label={label} checked={checked} onChange={onChange} /></div>;
}

export function Promos({ data, commit, notify, newPromo }: PageTools & { newPromo?: boolean }) {
  const [view, setView] = useState('Все');
  const [editor, setEditor] = useState<{ row: string[] | null } | null>(newPromo ? { row: null } : null);
  const statuses: Record<string, string> = { Активные: 'Активен', Запланированные: 'Запланирован', Закончились: 'Закончился' };
  const rows = data.promos.filter(row => view === 'Все' || row[4] === statuses[view]);
  function save(row: string[]) {
    const original = editor?.row?.[0];
    if (data.promos.some(existing => existing[0] === row[0] && existing[0] !== original)) return 'Промокод уже существует.';
    commit(original ? 'Изменён промокод' : 'Создан промокод', row[0], previous => ({
      ...previous, promos: original ? previous.promos.map(existing => existing[0] === original ? row : existing) : [row, ...previous.promos],
    }));
    setView('Все');
    setEditor(null);
    notify('Промокод сохранён в демо');
  }
  return <section className="stack">
    <PageHeading copy={[promos.heading[0], promos.heading[1] + ' · Демо: данные не связаны с сервером']}><Button variant="primary" onClick={() => setEditor({ row: null })}>Создать промокод</Button></PageHeading>
    <Chips options={promos.filters} value={view} onChange={setView} label="Статус промокода" />
    <Table {...promos} label="Промокоды" rows={rows}
      cell={(value, column, row) => column === 0 ? <button className="text-button medium" onClick={() => setEditor({ row: [...row] })}>{value}</button> : undefined} />
    {editor && <PromoForm key={editor.row?.[0] ?? 'new'} current={editor.row} save={save} onClose={() => {
      setEditor(null);
      if (newPromo) window.location.hash = '/promos';
    }} />}
  </section>;
}

function BannerForm({ item, placement, onSave, onClose }: { item: Banner | null; placement: string; onSave: (item: Banner) => void; onClose: () => void }) {
  const [selected, setSelected] = useState(item?.placement ?? placement);
  const [enabled, setEnabled] = useState(item?.enabled ?? true);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const input = (name: string) => String(fields.get(name) ?? '').trim();
    if (!input('title')) return;
    onSave({
      title: input('title'), caption: input('caption'), placement: selected,
      timing: input('timing') || selected + ', без срока', audience: input('audience') || 'всем',
      status: enabled ? (item?.status === 'Запланирован' ? item.status : 'Показывается') : 'Выключен',
      tone: input('tone'), enabled,
    });
  }
  return <Drawer title={item ? 'Редактировать баннер · демо' : 'Новый баннер · демо'} onClose={onClose}>
    <form className="drawer-form" onSubmit={submit}>
      <div className="form-stack">
        <Input label="Заголовок" name="title" defaultValue={item?.title} maxLength={80} required />
        <Input label="Подпись" name="caption" defaultValue={item?.caption} maxLength={100} />
        <Field label="Размещение"><select value={selected} onChange={event => setSelected(event.target.value)}>{banners.filters.map(option => <option key={option}>{option}</option>)}</select></Field>
        <Input label="Период показа" name="timing" defaultValue={item?.timing} placeholder="25 дек — 10 янв" />
        <Input label="Кому показывать" name="audience" defaultValue={item?.audience} placeholder="всем" />
        <Field label="Цвет карточки"><select name="tone" defaultValue={item?.tone === 'expired' ? '' : item?.tone ?? 'blue'}>
          <option value="blue">Акцентный</option><option value="lime">Лаймовый</option><option value="">Нейтральный</option>
        </select></Field>
        <SwitchField label="Показывать баннер" hint="Баннер доступен выбранной аудитории" checked={enabled} onChange={setEnabled} />
      </div>
      <FormActions onClose={onClose} action="Сохранить" />
    </form>
  </Drawer>;
}

export function Banners({ data, commit, notify }: PageTools) {
  const [view, setView] = useState(banners.filters[0]);
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const visible = data.banners.map((banner, index) => ({ banner, index })).filter(({ banner }) => banner.placement === view);
  const item = typeof editing === 'number' ? data.banners[editing] : null;
  return <section className="stack">
    <PageHeading copy={[banners.heading[0], banners.heading[1] + ' · Демо: данные не связаны с сервером']}><Button variant="primary" onClick={() => setEditing('new')}>Новый баннер</Button></PageHeading>
    <Chips options={banners.filters} label="Размещение" value={view} onChange={setView} />
    <div className="banner-list">
      {visible.map(({ banner, index }) => <article className="banner-row" key={index}>
        <button className={`banner-preview ${banner.tone}`} onClick={() => setEditing(index)} title="Редактировать баннер">
          <b>{banner.title}</b><small>{banner.caption}</small>
        </button>
        <div className="banner-copy"><h3>{banner.title}</h3><p>{banner.timing}</p><p>Кому: {banner.audience}</p></div>
        <Badge label={banner.status} />
        <Switch label={banner.title} checked={banner.enabled} onChange={enabled => commit('Изменён показ баннера', banner.title, previous => ({
          ...previous, banners: previous.banners.map((entry, i) => i === index ? {
            ...entry, enabled, status: enabled ? 'Показывается' : 'Выключен',
          } : entry),
        }))} />
      </article>)}
      {!visible.length && <div className="card"><Empty title="Здесь пока нет баннеров" description="Добавьте карточку для этого размещения." /></div>}
    </div>
    {editing !== null && <BannerForm item={item} placement={view} onClose={() => setEditing(null)} onSave={updated => {
      commit(item ? 'Изменён баннер' : 'Создан баннер', updated.title, previous => ({
        ...previous, banners: editing === 'new' ? [...previous.banners, updated] : previous.banners.map((entry, i) => i === editing ? updated : entry),
      }));
      setView(updated.placement);
      setEditing(null);
      notify('Баннер сохранён в демо');
    }} />}
  </section>;
}

const campaignColumns: Column[] = [
  { label: 'Рассылка', width: null }, { label: 'Аудитория', width: 220 }, { label: 'Отправка', width: 165 }, { label: 'Статус', width: 140, right: true },
];

function CampaignForm({ existing, onSave, onClose }: { existing?: Campaign; onSave: (campaign: Campaign) => void; onClose: () => void }) {
  const [text, setText] = useState(existing?.text ?? '');
  return <Drawer title={existing ? 'Рассылка · демо' : 'Новая рассылка · демо'} onClose={onClose}>
    <form className="drawer-form" onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      const name = String(fields.get('name')).trim();
      if (!name || !text.trim()) return;
      onSave({ name, text: text.trim(), audience: String(fields.get('audience')), when: String(fields.get('when') || 'Без даты'), status: 'Запланирована' });
    }}>
      <div className="form-stack">
        <Input label="Название рассылки" name="name" defaultValue={existing?.name} required />
        <Field label="Текст пуша"><textarea value={text} onChange={event => setText(event.target.value)} rows={3} maxLength={160} required /></Field>
        <Field label="Аудитория"><select name="audience" defaultValue={existing?.audience}><option>Все пользователи</option><option>Купили eSIM</option><option>С копилкой</option><option>Пришли по ссылке</option></select></Field>
        <Input label="Время отправки" name="when" type="datetime-local" defaultValue={existing?.when} required />
        <div className="push-preview"><h3>Гигнали!</h3><p>{text || 'Введите текст для предпросмотра'}</p></div>
      </div>
      <FormActions onClose={onClose} action="Запланировать" />
    </form>
  </Drawer>;
}

export function Pushes({ data, commit, notify }: PageTools) {
  const [view, setView] = useState(push.filters[0]);
  const [editing, setEditing] = useState<'new' | number | null>(null);
  const campaigns = data.campaigns.map(campaign => [campaign.name, campaign.audience, campaign.when, campaign.status]);
  return <section className="stack">
    <PageHeading copy={[push.heading[0], push.heading[1] + ' · Демо: данные примерные, отправка отключена']}><Button variant="primary" onClick={() => setEditing('new')}>Новая рассылка</Button></PageHeading>
    <Chips options={push.filters} label="Тип уведомлений" value={view} onChange={setView} />
    {view === push.filters[0] ? <>
      <Table {...push} label="Автоматические уведомления" cell={(_, col, row, i) => col === push.columns.length - 1
        ? <Switch checked={data.autoPush[i]} label={row[0]} onChange={enabled => commit('Изменено автоуведомление', row[0], previous => ({
          ...previous, autoPush: previous.autoPush.map((flag, index) => index === i ? enabled : flag),
        }))} /> : undefined} />
      <Notice copy={push.rules[0]} />
    </> : <Table columns={campaignColumns} rows={campaigns} label="Рассылки"
      cell={(value, col, _, i) => col === 0 ? <button className="text-button" onClick={() => setEditing(i)}>{value}</button> : undefined} />}
    {editing !== null && <CampaignForm existing={typeof editing === 'number' ? data.campaigns[editing] : undefined}
      onClose={() => setEditing(null)} onSave={campaign => {
        commit('Запланирована рассылка', campaign.name, previous => ({ ...previous,
          campaigns: editing === 'new' ? [campaign, ...previous.campaigns]
            : previous.campaigns.map((entry, i) => i === editing ? campaign : entry),
        }));
        setView('Рассылки');
        setEditing(null);
        notify('Рассылка сохранена в демо');
      }} />}
  </section>;
}
