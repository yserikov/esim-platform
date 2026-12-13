import { useState, type ReactNode } from 'react';
import { overview, person } from './design-data';
import { icons, kitAssets } from './kit-assets';
import { Asset, Badge, Button, Chips, Drawer, Field, Icon, Input, Metrics, Notice, PageHeading, Progress, Segmented, Switch, Table, type Column } from './ui';

const palette = [
  ['bg/page', 'var(--page)'], ['bg/sidebar', 'var(--sidebar)'], ['bg/surface', 'var(--surface)'],
  ['bg/surface-2', 'var(--surface-2)'], ['bg/input', 'var(--sidebar)'], ['bg/overlay', '#000'],
  ['border/default', 'var(--surface-2)'], ['border/strong', 'var(--strong)'], ['border/focus', 'var(--accent)'],
  ['text/primary', 'var(--primary)'], ['text/secondary', 'var(--muted)'], ['text/tertiary', 'var(--tertiary)'],
  ['text/on-accent', 'var(--primary)'], ['text/on-lime', 'var(--sidebar)'], ['text/inverse', 'var(--sidebar)'],
  ['accent/default', 'var(--accent)'], ['accent/hover', 'var(--accent-hover)'], ['accent/pressed', 'var(--accent-pressed)'],
  ['accent/soft', 'var(--accent-soft)'], ['success/default', 'var(--lime)'], ['success/text', 'var(--sidebar)'],
  ['danger/default', 'var(--danger)'], ['warning/default', '#ffb547'], ['status/wait-bg', 'var(--surface-2)'], ['status/wait-text', '#aeaeb2'],
];

const typeScale = [['Display', 40, 48, 700], ['H1', 28, 34, 700], ['H2', 22, 28, 700], ['H3', 17, 24, 600],
  ['Body L', 16, 24, 400], ['Body M', 15, 21, 400], ['Body S', 14, 20, 400], ['Label', 13, 18, 500], ['Caption', 12, 17, 400]] as const;
const names = ['Основы', 'Иконки', 'Кнопки', 'Поля ввода', 'Выбор и фильтры', 'Статусы и данные',
  'Таблица', 'Окна и обратная связь', 'Навигация и каркас', 'Шаблоны страниц', 'Правила'];
const examples: Column[] = [{ label: 'Пользователь', width: null }, { label: 'Операция', width: 180 }, { label: 'Сумма', width: 95, right: true }, { label: 'Статус', width: 130, right: true }];
const states = ['В обработке', 'Начислено', 'Списано', 'Отменено', 'Не активирована', 'Активна', 'Закончилась',
  'Возврат', 'Копит', 'На проверке', 'Сгорело', 'Активен', 'Запланирован', 'Показывается'];

function Group({ title, children }: { title: string; children: ReactNode }) {
  return <section className="card form-stack"><h2>{title}</h2>{children}</section>;
}

export function Kit({ notify }: { notify: (message: string, tone?: 'success' | 'error') => void }) {
  const [section, setSection] = useState(names[0]);
  const [active, setActive] = useState(true);
  const [option, setOption] = useState('Все');
  const [segment, setSegment] = useState('Неделя');
  const [tab, setTab] = useState('Операции');
  const [file, setFile] = useState('');
  const [page, setPage] = useState(1);
  const [tableState, setTableState] = useState('Заполнено');
  const [modal, setModal] = useState<'drawer' | 'confirm' | null>(null);
  const [tool, setTool] = useState(false);
  return <section className="stack">
    <PageHeading copy={['UI-кит', 'Компоненты и правила админки']} />
    <Chips options={names} value={section} onChange={setSection} label="Раздел UI-кита" />
    {section === 'Основы' && <>
      <Group title="Цвета"><div className="swatches">{palette.map(([label, color]) => <div key={label}>
        <span style={{ background: color }} /><small>{label}</small>
      </div>)}</div></Group>
      <Group title="Типографика">{typeScale.map(([name, size, lineHeight, weight]) => <div className="row-between" key={name}>
        <span style={{ fontSize: size, lineHeight: lineHeight + 'px', fontWeight: weight }}>Гигнали! Админка</span>
        <span className="muted">{name} · {size}/{lineHeight}</span>
      </div>)}</Group>
      <Group title="Отступы и скругления"><div className="wrap">
        {[4, 8, 12, 16, 20, 24, 32, 40, 64].map(size => <div className="spacing-sample" key={size}><span style={{ width: size }} />{size} px</div>)}
      </div><div className="wrap">{[8, 10, 12, 16, 20, 24].map(radius => <div className="radius-sample" key={radius} style={{ borderRadius: radius }}>{radius}</div>)}</div></Group>
    </>}
    {section === 'Иконки' && <Group title="Иконки 24 px">
      <div className="kit-icons">{Object.keys(icons).map(name => <div key={name}><Icon name={name} /><small>{name}</small></div>)}</div>
    </Group>}
    {section === 'Кнопки' && <>
      <Group title="Кнопка">
        {(['primary', 'secondary', 'outline', 'ghost', 'danger'] as const).map(variant => <div key={variant} className="wrap">
          <Button size="large" variant={variant} onClick={() => notify('Сохранено в демо')}>Сохранить</Button>
          <Button variant={variant} onClick={() => notify('Сохранено в демо')}>Сохранить</Button>
          <Button variant={variant} size="small" onClick={() => notify('Сохранено в демо')}>Сохранить</Button>
          <Button variant={variant} disabled>Сохранить</Button>
          <Button variant={variant} disabled><span className="spinner" />Сохраняем</Button>
        </div>)}
      </Group>
      <Group title="Кнопка-иконка и ссылка"><div className="wrap">
        <button className="icon-button" aria-label="Действия" onClick={() => notify('Действия')}><Icon name="more" /></button>
        <button className="icon-button" aria-label="Действия недоступны" disabled><Icon name="more" /></button>
        <a className="inline-link" href="#/orders">Все операции <Asset file={kitAssets.buttons[0]} /></a>
      </div></Group>
    </>}
    {section === 'Поля ввода' && <Group title="Поля и состояния">
      <div className="form-grid">
        <Input label="Размер скидки" defaultValue="20" unit="%" hint="От 1 до 100" />
        <Input label="Размер скидки" placeholder="Например, 20" unit="%" />
        <Input label="Размер скидки" defaultValue="120" error="Введите число от 1 до 100" />
        <Input label="Размер скидки" defaultValue="20" disabled />
        <Field label="Поиск"><span className="leading-icon"><Asset file={kitAssets.inputs[3]} /></span><input type="search" placeholder="Имя или номер заказа" /></Field>
        <Field label="Страна"><select defaultValue="Турция"><option>Турция</option><option>Грузия</option><option>ОАЭ</option></select><span className="affix"><Asset file={kitAssets.inputs[2]} /></span></Field>
        <Field label="Действует"><input type="date" /><span className="affix"><Asset file={kitAssets.inputs[1]} /></span></Field>
        <Field label="Текст пуша"><textarea rows={3} defaultValue="Паша набрал 500 ₽, +200 ₽ в копилке" /></Field>
      </div>
      <label className="drop-zone"><Asset file={kitAssets.inputs[0]} /><span>{file || 'Перетащите картинку или выберите'}</span>
        <input type="file" accept="image/*" onChange={event => setFile(event.target.files?.[0]?.name ?? '')} />
      </label>
    </Group>}
    {section === 'Выбор и фильтры' && <>
      <Group title="Тумблер, чекбокс и радио">
        <div className="row-between"><div>Только на первую покупку<p className="muted">Для новых пользователей</p></div><Switch label="Только на первую покупку" checked={active} onChange={setActive} /></div>
        <div className="wrap"><Switch label="Недоступная настройка" checked={false} onChange={() => {}} disabled />
          <Asset file={kitAssets.filters[1]} /><label className="wrap"><input type="checkbox" defaultChecked /> Турция</label>
          <Asset file={kitAssets.filters[0]} /><label className="wrap"><input type="radio" name="kit-region" defaultChecked /> Таиланд</label>
          <label className="wrap"><input type="radio" name="kit-region" /> Европа</label>
        </div>
      </Group>
      <Group title="Сегменты, чипы и вкладки">
        <Segmented label="Период" options={['Сегодня', 'Неделя', 'Месяц']} value={segment} onChange={setSegment} />
        <Chips label="Статус" options={['Все', 'В обработке', 'Начислено']} value={option} onChange={setOption} />
        <div className="tabs" role="tablist" aria-label="Вкладки профиля">{['Операции', 'eSIM', 'Друзья'].map(value =>
          <button role="tab" aria-selected={value === tab} key={value} onClick={() => setTab(value)}>{value}</button>)}</div>
      </Group>
    </>}
    {section === 'Статусы и данные' && <>
      <Group title="Словарь статусов"><div className="wrap">{states.map(state => <Badge key={state} label={state} />)}</div></Group>
      <Group title="Метрики"><Metrics values={person.metrics.slice(0, 3)} highlight={0} /></Group>
      <Group title="Аватары, счётчик, прогресс и график">
        <div className="wrap"><span className="avatar">АК</span><span className="avatar">М</span><span className="counter">7</span></div>
        <Progress value={64} label="320 из 500 ₽" />
        <div className="bars">{overview.days.map(([amount, day, height], index) => <div key={day} className={index === 6 ? 'bar-item active' : 'bar-item'}>
          <b>{amount}</b><span style={{ height: Number(height) }} /><p>{day}</p>
        </div>)}</div>
      </Group>
    </>}
    {section === 'Таблица' && <>
      <Group title="Таблица и состояния">
        <Chips label="Состояние таблицы" options={['Заполнено', 'Пусто', 'Загрузка', 'Ошибка']} value={tableState} onChange={setTableState} />
        <Table columns={examples} label="Таблица UI-кита" loading={tableState === 'Загрузка'}
          error={tableState === 'Ошибка' ? 'Не удалось загрузить список' : undefined} retry={() => setTableState('Заполнено')} rows={tableState === 'Заполнено'
          ? [[page === 1 ? 'Аня Ким' : 'Паша Смирнов', 'Кэшбэк 5%', '+45 ₽', 'В обработке']] : []}
          cell={(value, col) => col === 0 ? <label className="wrap"><input type="checkbox" /><span className="avatar">АК</span>{value}</label>
            : col === 1 ? <span className="wrap">{value}<Asset file={kitAssets.table[0]} /></span> : undefined} />
        {tableState === 'Пусто' && <div className="wrap"><Asset file={kitAssets.table[1]} /><Button onClick={() => setTableState('Заполнено')}>Сбросить фильтры</Button></div>}
        <div className="row-between"><small className="muted">{page === 1 ? '1–20' : '21–40'} из 12 480</small>
          <div className="wrap">
            <button className="icon-button" disabled={page === 1} aria-label="Предыдущая страница" onClick={() => setPage(1)}><Asset file={kitAssets.table[2]} /></button>
            {[1, 2].map(value => <button className="chip" key={value} aria-pressed={page === value} onClick={() => setPage(value)}>{value}</button>)}
            <button className="icon-button" disabled={page === 2} aria-label="Следующая страница" onClick={() => setPage(2)}><Asset file={kitAssets.table[3]} /></button>
          </div>
        </div>
      </Group>
    </>}
    {section === 'Окна и обратная связь' && <>
      <Group title="Плашки">{['Акцент', 'Информация', 'Успех', 'Ошибка', 'Предупреждение'].map((state, index) => <div key={state} className={'kit-notice tone-' + index}>
        <Asset file={kitAssets.feedback[index]} /><div><h3>{state === 'Акцент' ? 'Кэшбэк в обработке нельзя потратить' : state}</h3>
          <p>Пока eSIM не активирована, начисление не входит в баланс.</p></div>
      </div>)}</Group>
      <Group title="Тост, меню, подсказка и окна">
        <div className="wrap">
          <Button onClick={() => notify('Промокод создан')}><Icon name="check" />Тост успеха</Button>
          <Button onClick={() => notify('Не удалось сохранить в демо', 'error')}><Icon name="alert" />Тост ошибки</Button>
          <Button onClick={() => setModal('confirm')}>Окно подтверждения</Button>
          <Button variant="primary" onClick={() => setModal('drawer')}>Открыть шторку</Button>
          <Button aria-expanded={tool} onClick={() => setTool(!tool)} title="Рубли появятся после активации eSIM">Подсказка</Button>
        </div>
        {tool && <div className="tooltip" role="tooltip">Рубли появятся после активации eSIM</div>}
        <details className="kit-menu"><summary>Действия</summary>
          <button className="text-button" onClick={() => notify('Скопирована ссылка')}>Скопировать ссылку</button>
          <button className="text-button" onClick={() => setModal('confirm')}>Заблокировать</button>
        </details>
        <div className="form-grid"><Input label="Начало периода" type="date" /><Input label="Конец периода" type="date" /></div>
        <div className="wrap">{kitAssets.feedback.slice(5).map(file => <Asset key={file} file={file} />)}</div>
      </Group>
    </>}
    {section === 'Навигация и каркас' && <>
      <Group title="Пункты сайдбара">
        <div className="kit-sidebar">{['Обзор', 'Пользователи', 'Заказы eSIM', 'Копилка', 'Друзья', 'Промокоды', 'Баннеры', 'Пуши', 'Настройки программы'].map((label, index) =>
          <div className={'nav-link' + (index === 3 ? ' selected' : '')} key={label}>
            <Asset file={kitAssets.shell[index + 4]} /> {label}{index === 4 && <span className="counter">7</span>}
          </div>)}</div>
        <div className="wrap">{kitAssets.shell.filter((_, i) => i < 4 || i > 12).map(file => <Asset key={file} file={file} />)}</div>
      </Group>
      <Group title="Шапка, ключ — значение и карточка">
        <PageHeading copy={['Копилка', 'Все начисления и списания пользователей']}><Button variant="primary" onClick={() => setModal('drawer')}>Начислить вручную</Button></PageHeading>
        <dl className="det-grid"><dt>Способ оплаты</dt><dd>СБП, −10% другу</dd></dl>
        <div className="setting-rule"><span>✓</span><div><h3>Обмен на eSIM только целиком</h3><p className="muted">Частично копилкой не платим</p></div></div>
        <div className="banner-row"><div className="banner-preview blue"><b>−20% на Новый год</b><small>Промокод NEWYEAR</small></div>
          <div className="banner-copy"><h3>−20% на Новый год</h3><p>Главная, 1-й, 25 дек — 10 янв</p></div>
          <Badge label="Запланирован" /><Switch label="Показ баннера" checked={active} onChange={setActive} /></div>
      </Group>
    </>}
    {section === 'Шаблоны страниц' && <Group title="Шаблоны страниц">
      {[
        ['Список', '#/savings', 'Шапка раздела, метрики, фильтры и таблица'],
        ['Карточка объекта', '#/users/' + encodeURIComponent('Аня Ким'), 'Шапка объекта, ключевые метрики, вкладки и таблица'],
        ['Настройки', '#/settings', 'Шапка с кнопкой сохранения, карточки с полями и правилами'],
        ['Список и шторка', '#/promos/new', 'Промокоды, список и шторка создания'],
      ].map(([label, href, copy]) => <a href={href} className="template-link" key={label}><h3>{label}</h3><p className="muted">{copy}</p><Icon name="arrowUpRight" /></a>)}
    </Group>}
    {section === 'Правила' && <>
      <Group title="Цвет и акценты"><p>Акцентный цвет обозначает действие, лайм — успешный результат и доступные деньги, красный — ошибку или отмену.</p></Group>
      <Group title="Тексты"><p>Блок строится от результата. Заголовки и кнопки без точки в конце. Деньги — «1 240 ₽», начисление — «+45 ₽», списание — «−890 ₽».</p></Group>
      <Group title="Правила программы"><Notice copy={['Кэшбэк в обработке нельзя потратить', 'Деньги станут доступны после активации eSIM.']} />
        <p>Обмен на eSIM доступен только целиком. Возврат оформляется до активации.</p></Group>
    </>}
    {modal && <Drawer title={modal === 'drawer' ? 'Новый промокод' : 'Начислить 200 ₽ Ане Ким?'} centered={modal === 'confirm'} onClose={() => setModal(null)}>
      <article className="form-stack">
        {modal === 'drawer' ? <><Input label="Код" placeholder="NEWYEAR" /><Input label="Размер" type="number" defaultValue={20} unit="%" /></>
          : <p>Рубли сразу станут доступны в копилке пользователя.</p>}
      </article>
      <div className="dialog-footer"><Button onClick={() => setModal(null)}>Отмена</Button><Button variant="primary" onClick={() => {
        setModal(null); notify('Сохранено в демо');
      }}>{modal === 'drawer' ? 'Создать промокод' : 'Начислить'}</Button></div>
    </Drawer>}
  </section>;
}
