import { useEffect, useState, type FormEvent } from 'react';
import { bannerHeight } from '../../../packages/shared/contracts/banners';
import type { AdminBanner, AdminBanners, BannerPlacement, BannerTone, BannerWrite } from '../../../packages/shared/contracts/banners';
import { formatTableDate, useLiveData } from './live-pages';
import { Badge, Button, Drawer, Empty, Field, Input, PageHeading, Switch } from './ui';

const statuses = {
  active: 'Показывается',
  scheduled: 'Запланирован',
  expired: 'Закончился',
  disabled: 'Выключен',
};
const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const placementLabels: Record<BannerPlacement, string> = {
  top: 'Сверху',
  below_savings: 'Под баннером «Копите на интернет»',
};
const maxImageBytes = 4 * 1024 * 1024;
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

async function changeBanner(path: string, method: 'POST' | 'DELETE', body?: object): Promise<void> {
  const response = await fetch('/api/admin/banners/' + path, {
    method, headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body && JSON.stringify(body), redirect: 'error',
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error?.message || data?.detail || 'Не удалось изменить баннер.');
  }
}

function localDate(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1]);
    reader.onerror = () => reject(new Error('Не удалось прочитать изображение.'));
    reader.readAsDataURL(file);
  });
}

function BannerForm({ item, onSaved, onClose }: { item: AdminBanner | null; onSaved: () => void; onClose: () => void }) {
  const [id] = useState(() => item?.id ?? crypto.randomUUID());
  const [enabled, setEnabled] = useState(item?.enabled ?? true);
  const [height, setHeight] = useState(item?.height?.toString() ?? '');
  const [file, setFile] = useState<File>();
  const [removeImage, setRemoveImage] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!file) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const input = (name: string) => String(fields.get(name) ?? '').trim();
    const starts = input('starts_at');
    const ends = input('ends_at');
    setError('');
    setBusy(true);
    try {
      const body: BannerWrite = {
        title: input('title'), caption: input('caption'), tone: input('tone') as BannerTone,
        placement: input('placement') as BannerPlacement,
        height: height ? Number(height) : null,
        target_url: input('target_url') || null, position: Number(input('position')), enabled,
        starts_at: starts ? new Date(starts).toISOString() : null,
        ends_at: ends ? new Date(ends).toISOString() : null,
      };
      if (!body.title) throw new Error('Введите заголовок баннера.');
      if (body.starts_at && body.ends_at && body.starts_at >= body.ends_at) {
        throw new Error('Окончание показа должно быть позже начала.');
      }
      if (file) body.image_base64 = await readBase64(file);
      else if (removeImage) body.image_base64 = null;
      await changeBanner(item ? id + '?require_existing=true' : id, 'POST', body);
      onSaved();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Не удалось сохранить баннер.');
    } finally {
      setBusy(false);
    }
  }

  const preview = previewUrl || (!removeImage ? item?.image_path : null);
  const previewHeight = Number(height);
  const previewRatio = previewHeight >= bannerHeight.min && previewHeight <= bannerHeight.max
    ? { aspectRatio: `351 / ${previewHeight}` } : undefined;
  const close = () => { if (!busy) onClose(); };
  return <Drawer title={item ? 'Редактировать баннер' : 'Новый баннер'} onClose={close}>
    <form className="drawer-form" onSubmit={submit}>
      <fieldset className="form-stack banner-fields" disabled={busy}>
        <Input label="Заголовок" name="title" defaultValue={item?.title} maxLength={80}
          hint="Используется и для озвучивания изображения" required />
        <Input label="Подпись" name="caption" defaultValue={item?.caption} maxLength={120} />
        <Input label="Высота баннера" type="number" value={height} onChange={event => setHeight(event.target.value)}
          min={bannerHeight.min} max={bannerHeight.max} step={1} placeholder="Автоматически" unit="px"
          hint="Оставьте поле пустым, чтобы высота подстраивалась автоматически." />
        <Input label="Изображение" type="file" accept={imageTypes.join(',')}
          hint="JPEG, PNG или WebP до 4 МБ. Для карточки подойдёт пропорция 2,1:1."
          onChange={event => {
            const next = event.target.files?.[0];
            if (!next) return;
            event.target.value = '';
            if (!imageTypes.includes(next.type) || !next.size || next.size > maxImageBytes) {
              setError('Выберите изображение JPEG, PNG или WebP до 4 МБ.');
              return;
            }
            setError('');
            setRemoveImage(false);
            setFile(next);
          }} />
        {preview && <div className="banner-image-editor">
          <img src={preview} alt="Предпросмотр изображения" style={previewRatio} />
          <Button size="small" onClick={() => { setFile(undefined); setPreviewUrl(''); setRemoveImage(true); }}>Убрать изображение</Button>
        </div>}
        <Input label="Ссылка по нажатию" name="target_url" type="url" pattern="https://.*" maxLength={2083}
          defaultValue={item?.target_url ?? ''} placeholder="https://…" />
        <Field label="Позиция на главной"><select name="placement" defaultValue={item?.placement ?? 'top'}>
          <option value="top">{placementLabels.top}</option>
          <option value="below_savings">{placementLabels.below_savings}</option>
        </select></Field>
        <div className="form-grid">
          <Field label="Цвет текстовой карточки"><select name="tone" defaultValue={item?.tone ?? 'blue'}>
            <option value="blue">Акцентный</option><option value="lime">Лаймовый</option><option value="neutral">Нейтральный</option>
          </select></Field>
          <Input label="Порядок показа" name="position" type="number" defaultValue={item?.position ?? 100}
            min={0} max={9999} hint="Меньшее число показывается выше в выбранной позиции" required />
          <Input label="Начало показа" name="starts_at" type="datetime-local" defaultValue={localDate(item?.starts_at)} />
          <Input label="Окончание показа" name="ends_at" type="datetime-local" defaultValue={localDate(item?.ends_at)} />
        </div>
        <p className="muted">Часовой пояс браузера {timeZone}. Пустые даты означают показ без ограничения по времени.</p>
        <div className="row-between"><p>Показывать на главной</p><Switch label="Показывать на главной" checked={enabled} onChange={setEnabled} /></div>
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="dialog-footer"><Button onClick={close} disabled={busy}>Отмена</Button>
        <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить'}</Button></div>
    </form>
  </Drawer>;
}

export function Banners({ notify }: { notify: (message: string, tone?: 'success' | 'error') => void }) {
  const result = useLiveData<AdminBanners>('/banners');
  const [editing, setEditing] = useState<AdminBanner | 'new' | null>(null);
  const [deleting, setDeleting] = useState<AdminBanner | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [busy, setBusy] = useState(false);
  const banners = result.data?.data ?? [];
  async function setVisibility(banner: AdminBanner, enabled: boolean) {
    setBusy(true);
    try {
      await changeBanner(banner.id + '/visibility', 'POST', { enabled });
      notify(enabled ? 'Показ включён' : 'Показ выключен');
      result.retry();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось изменить показ.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function deleteBanner() {
    if (busy || !deleting) return;
    setBusy(true);
    setDeleteError('');
    try {
      await changeBanner(deleting.id, 'DELETE');
      setDeleting(null);
      result.retry();
      notify('Баннер удалён');
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Не удалось удалить баннер.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="stack">
    <PageHeading copy={['Баннеры', 'Рекламные карточки на главной странице приложения']}>
      <Button variant="primary" disabled={busy} onClick={() => setEditing('new')}>Новый баннер</Button>
    </PageHeading>
    {result.loading ? <p className="muted" role="status">Загружаем баннеры…</p> :
      result.error ? <div className="card"><Empty title={result.error}><Button onClick={result.retry}>Повторить</Button></Empty></div> :
      !banners.length ? <div className="card"><Empty title="Баннеров пока нет" /></div> :
      <div className="banner-list">{banners.map(banner => <article className="banner-row" key={banner.id}>
        <button type="button" className={`banner-preview ${banner.tone}${banner.image_path ? ' with-image' : ''}`}
          style={banner.image_path && banner.height ? { aspectRatio: `351 / ${banner.height}` } : undefined}
          onClick={() => setEditing(banner)} disabled={busy} aria-label={`Редактировать баннер «${banner.title}»`}>
          {banner.image_path ? <img src={banner.image_path} alt="" /> : <><b>{banner.title}</b><small>{banner.caption}</small></>}
        </button>
        <div className="banner-copy">
          <h3>{banner.title}</h3>
          <p>{placementLabels[banner.placement ?? 'top']} · {banner.height ? `${banner.height} px` : 'Автовысота'}</p>
          <p>Порядок {banner.position} · {banner.starts_at ? 'с ' + formatTableDate(banner.starts_at) : 'сразу'}
            {banner.ends_at ? ' до ' + formatTableDate(banner.ends_at) : ' · без даты окончания'}</p>
        </div>
        <Badge label={statuses[banner.status]} />
        <Switch label={`Показывать баннер «${banner.title}»`} disabled={busy} checked={banner.enabled}
          onChange={enabled => void setVisibility(banner, enabled)} />
        <Button size="small" variant="danger" disabled={busy} aria-label={`Удалить баннер «${banner.title}»`}
          onClick={() => { setDeleteError(''); setDeleting(banner); }}>Удалить</Button>
      </article>)}</div>}
    {editing !== null && <BannerForm item={editing === 'new' ? null : editing} onClose={() => setEditing(null)}
      onSaved={() => { setEditing(null); result.retry(); notify('Баннер сохранён'); }} />}
    {deleting && <Drawer centered title="Удалить баннер?" onClose={() => { if (!busy) setDeleting(null); }}>
      <p>«{deleting.title}» исчезнет из админки и с главной после обновления списка. Восстановить баннер нельзя.</p>
      {deleteError && <p className="error" role="alert">{deleteError}</p>}
      <div className="dialog-footer">
        <Button disabled={busy} onClick={() => setDeleting(null)}>Отмена</Button>
        <Button variant="danger" disabled={busy} onClick={() => void deleteBanner()}>{busy ? 'Удаляем…' : 'Удалить'}</Button>
      </div>
    </Drawer>}
  </section>;
}
