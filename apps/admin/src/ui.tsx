import { Fragment, useEffect, useRef, type ButtonHTMLAttributes, type CSSProperties, type InputHTMLAttributes, type ReactNode } from 'react';
import { icons } from './kit-assets';

export function Asset({ file, className }: { file: string; className?: string }) {
  return <img src={import.meta.env.BASE_URL + 'assets/' + file} alt="" className={className} />;
}

export function Icon({ name }: { name: string }) {
  return <Asset file={icons[name]} />;
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'small' | 'large';
};
export function Button({ variant = 'secondary', size, className, type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={['button', variant, size, className].filter(Boolean).join(' ')} {...props} />;
}

export function PageHeading({ copy, children }: { copy: readonly string[]; children?: ReactNode }) {
  return <header className="page-heading">
    <div><h1>{copy[0]}</h1>{copy[1] && <p>{copy[1]}</p>}</div>
    {children && <div className="actions">{children}</div>}
  </header>;
}

type ChoiceProps = { options: readonly string[]; value: string; onChange: (value: string) => void; label: string };
export function Chips({ options, value, onChange, label, divideAt, disabledOptions = [] }: ChoiceProps & { divideAt?: number; disabledOptions?: readonly string[] }) {
  return <div className="chips" role="group" aria-label={label}>{options.map((option, index) => <Fragment key={option}>
    {index === divideAt && <span className="chip-divider" aria-hidden="true" />}
    <button className="chip" type="button" aria-pressed={option === value} disabled={disabledOptions.includes(option)} title={disabledOptions.includes(option) ? "Данные пока недоступны" : undefined} onClick={() => onChange(option)}>{option}</button>
  </Fragment>)}</div>;
}

export function Segmented({ options, value, onChange, label, equal }: ChoiceProps & { equal?: boolean }) {
  return <div className={equal ? 'segmented equal' : 'segmented'} role="group" aria-label={label}>
    {options.map(option => <button key={option} type="button" aria-pressed={option === value} onClick={() => onChange(option)}>{option}</button>)}
  </div>;
}

export function Metrics({ values, highlight, links }: { values: readonly (readonly string[])[]; highlight?: number; links?: Record<number, string> }) {
  return <div className="metrics" style={{ '--columns': values.length } as CSSProperties}>
    {values.map(([label, amount, hint], index) => {
      const body = <><p>{label}</p><strong>{amount}</strong><small>{hint}</small></>;
      const className = index === highlight ? 'metric lime' : 'metric';
      return links?.[index] ? <a href={links[index]} key={label} className={className}>{body}</a>
        : <div key={label} className={className}>{body}</div>;
    })}
  </div>;
}

export function Notice({ copy }: { copy: readonly string[] }) {
  return <aside className="notice">
    <span className="notice-icon" aria-hidden="true">i</span>
    <div><h3>{copy[0]}</h3><p>{copy[1]}</p></div>
  </aside>;
}

function badgeTone(label: string) {
  if (['Начислено', 'Активна', 'Активен', 'Показывается', 'Доступен', 'Отправлена', 'Выполнено'].includes(label)) return 'success';
  if (['Возврат', 'Отменено', 'Сгорело', 'Ошибка', 'Заблокирован'].includes(label)) return 'danger';
  if (['На проверке', 'В работе'].includes(label)) return 'accent';
  if (['В обработке', 'Не активирована', 'Запланирован', 'Запланирована', 'Новое'].includes(label)) return 'wait';
  return '';
}

export function Badge({ label }: { label: string }) {
  const tone = badgeTone(label);
  return <span className={`badge ${tone}`}>{tone === 'wait' && <Asset file="7e68723e6bcd1e36.svg" />}{label}</span>;
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (checked: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" className="switch" role="switch" aria-label={label} aria-checked={checked} disabled={disabled}
    onClick={() => onChange(!checked)}><Asset file={checked ? 'e6e7416f05db898b.svg' : 'e48d543caf01556a.svg'} /></button>;
}

export function Progress({ value, label, highlight = false }: { value: number; label?: string; highlight?: boolean }) {
  return <div>
    {label && <p className="progress-label">{label}</p>}
    <div className="track" role="progressbar" aria-label={label ?? 'Прогресс'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
      <span className={highlight ? 'complete' : ''} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  </div>;
}

export type Column = { label: string; width: number | null; right?: boolean };
type TableProps = {
  columns: readonly Column[]; rows: readonly (readonly string[])[]; muted?: readonly number[];
  medium?: readonly number[]; loading?: boolean; label: string; empty?: string; error?: string; retry?: () => void;
  cell?: (value: string, column: number, row: readonly string[], index: number) => ReactNode;
};
export function Table({ columns, rows, muted = [], medium = [], loading, label, empty, error, retry, cell }: TableProps) {
  if (error) return <div className="table-wrap">
    <Empty title={error}>{retry && <Button onClick={retry}>Повторить</Button>}</Empty>
  </div>;
  const widths = columns.map(column => column.width ? `${column.width}px` : 'minmax(120px, 1fr)');
  const min = columns.reduce((width, column) => width + (column.width ?? 120) + 16, 24);
  return <div className="table-wrap">
    <div className="table" role="table" aria-label={label} aria-busy={loading || undefined}
      style={{ '--table-cols': widths.join(' '), '--table-min': `${min}px` } as CSSProperties}>
      <div role="row" className="table-row table-head">
        {columns.map(({ label: heading, right }, index) => <div key={index} role="columnheader" aria-label={heading || 'Действие'}
          className={right ? 'right' : ''}>{heading}</div>)}
      </div>
      {loading ? Array.from({ length: 4 }, (_, i) => <div role="row" className="table-row" key={i}>
        {columns.map((_, j) => <div key={j} className="skeleton" role="cell" />)}
      </div>) : rows.map((row, i) => <div role="row" className="table-row" key={i}>
        {columns.map(({ right, label: heading }, j) => {
          const value = row[j] ?? '';
          return <div role="cell" key={j} className={['table-cell', right && 'right', muted.includes(j) && 'muted', medium.includes(j) && 'medium'].filter(Boolean).join(' ')}>
            {cell?.(value, j, row, i) ?? (heading === 'Статус' ? <Badge label={value} /> : value)}
          </div>;
        })}
      </div>)}
    </div>
    {!loading && rows.length === 0 && <Empty title={empty ?? 'Ничего не найдено'} description="Измените запрос или выберите другой фильтр." />}
  </div>;
}

export function Field({ label, hint, unit, error, children }: { label: string; hint?: string; unit?: string; error?: string; children: ReactNode }) {
  return <label className="field">
    <span className="field-label">{label}</span>
    <span className={error ? 'field-control error' : 'field-control'}>{children}{unit && <span className="affix">{unit}</span>}</span>
    {error ? <small className="error">{error}</small> : hint && <small>{hint}</small>}
  </label>;
}

export function Input({ label, hint, unit, error, ...props }: InputHTMLAttributes<HTMLInputElement> & {
  label: string; hint?: string; unit?: string; error?: string;
}) {
  return <Field label={label} hint={hint} unit={unit} error={error}><input {...props} aria-invalid={Boolean(error)} /></Field>;
}

export function Drawer({ title, children, onClose, centered = false }: { title: string; children: ReactNode; onClose: () => void; centered?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    element?.querySelector('h2')?.focus({ preventScroll: true });
    return () => { if (element?.open) element.close(); };
  }, []);
  return <dialog ref={dialog} aria-label={title} className={centered ? undefined : 'drawer'}
    onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="dialog-frame">
      <header className="row-between"><h2 tabIndex={-1}>{title}</h2><button className="icon-button" type="button" aria-label="Закрыть" onClick={onClose}><Icon name="x" /></button></header>
      {children}
    </section>
  </dialog>;
}

export function Empty({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return <div className="empty"><Icon name="search" /><h3>{title}</h3>{description && <p className="muted">{description}</p>}{children}</div>;
}

export function downloadCsv(name: string, columns: readonly Column[], rows: readonly (readonly string[])[]) {
  const quote = (value: string) => {
    const safe = /^[=+\-@\t\r\n]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const csv = [columns.map(column => column.label), ...rows].map(row => row.map(quote).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
