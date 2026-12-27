import { useFocusEffect } from '@react-navigation/native';
import { Image } from 'expo-image';
import { useCallback, useState } from 'react';
import { Alert, AppState, Linking } from 'react-native';
import type { BannerPlacement, HomeBanner } from '../../../../packages/shared/contracts/banners';
import { getApiBaseUrl, requestApi } from '../api/client';
import { colors } from '../theme';
import { fonts, StyleSheet } from '../ui/design';
import { Pressable, View } from '../ui/Surface';
import { Text } from '../ui/Text';

const refreshInterval = 60_000;
const backgrounds = { blue: colors.tariffAccent, lime: colors.lime, neutral: colors.surface };
type PromotionBanner = HomeBanner & { imageUrl: string | null };
type IncomingBanner = Omit<HomeBanner, 'placement' | 'height'> & { placement?: BannerPlacement; height?: number | null };

function isHomeBanner(value: unknown): value is IncomingBanner {
  if (!value || typeof value !== 'object') return false;
  const banner = value as Partial<HomeBanner>;
  return typeof banner.id === 'string' && typeof banner.title === 'string' && typeof banner.caption === 'string'
    && (banner.tone === 'blue' || banner.tone === 'lime' || banner.tone === 'neutral')
    && (banner.placement === undefined || banner.placement === 'top' || banner.placement === 'below_savings')
    && (banner.height == null || (Number.isInteger(banner.height) && banner.height > 0))
    && (banner.target_url === null || typeof banner.target_url === 'string')
    && (banner.image_path === null || typeof banner.image_path === 'string');
}

function Promotion({ banner }: { banner: PromotionBanner }) {
  const [loadedImage, setLoadedImage] = useState<string | null>(null);
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const target = banner.target_url?.startsWith('https://') ? banner.target_url : null;
  const image = banner.imageUrl !== failedImage ? banner.imageUrl : null;
  const height = banner.height;
  const textColor = banner.tone === 'lime' ? colors.ink : colors.text;
  const label = [banner.title, banner.caption].filter(Boolean).join('. ');
  const surface = [styles.card, { backgroundColor: backgrounds[banner.tone] },
    height !== null ? { height, minHeight: 0 } : image && styles.imageCard];
  const content = <>
    {(!image || loadedImage !== image) && <View style={[styles.copy, height !== null && styles.fixedCopy]}>
      <Text style={[styles.title, { color: textColor }]} numberOfLines={height === null ? undefined : height >= 108 ? 2 : 1}>{banner.title}</Text>
      {!!banner.caption && <Text style={[{ color: textColor }, height !== null && styles.fixedCaption]}
        numberOfLines={height === null ? undefined : height >= 128 ? 2 : 1}>{banner.caption}</Text>}
    </View>}
    {image && <Image key={image} source={{ uri: image }} style={styles.image} contentFit="cover"
      cachePolicy="memory" accessible={false} onDisplay={() => setLoadedImage(image)} onError={() => setFailedImage(image)} />}
  </>;

  if (!target) {
    return <View style={surface} accessible accessibilityRole="image" accessibilityLabel={label} testID={`home-promotion-${banner.id}`}>{content}</View>;
  }
  return <Pressable style={({ pressed }) => [...surface, pressed && styles.pressed]}
    accessibilityRole="link" accessibilityLabel={label} testID={`home-promotion-${banner.id}`}
    onPress={() => void Linking.openURL(target).catch(() => Alert.alert('Не удалось открыть ссылку'))}>{content}</Pressable>;
}

export function useHomePromotions(online: boolean) {
  const [banners, setBanners] = useState<PromotionBanner[]>([]);

  useFocusEffect(useCallback(() => {
    if (!online) {
      setBanners([]);
      return;
    }
    const controller = new AbortController();
    let loading = false;
    async function refresh() {
      if (loading || AppState.currentState === 'background' || AppState.currentState === 'inactive') return;
      loading = true;
      try {
        const result = await requestApi<{ data?: unknown }>('/api/home/banners', controller.signal);
        if (controller.signal.aborted) return;
        const items = Array.isArray(result?.data) ? result.data.filter(isHomeBanner) : [];
        const origin = items.length ? getApiBaseUrl() : '';
        setBanners(items.map(banner => ({
          ...banner,
          placement: banner.placement ?? 'top',
          height: banner.height ?? null,
          imageUrl: banner.image_path?.startsWith('/api/home/banners/') ? origin + banner.image_path : null,
        })));
      } catch {
        if (!controller.signal.aborted) setBanners([]);
      } finally {
        loading = false;
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), refreshInterval);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => { controller.abort(); clearInterval(timer); subscription.remove(); };
  }, [online]));

  return online ? banners : [];
}

export function HomePromotions({ banners, placement }: { banners: readonly PromotionBanner[]; placement: BannerPlacement }) {
  const items = banners.filter(banner => banner.placement === placement);
  if (!items.length) return null;
  const belowSavings = placement === 'below_savings';
  return <View style={[styles.list, belowSavings && styles.belowSavings]}
    testID={belowSavings ? 'home-promotions-below-savings' : 'home-promotions'}>
    {items.map(banner => <Promotion key={banner.id} banner={banner} />)}
  </View>;
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  belowSavings: { marginHorizontal: 12, marginTop: 12 },
  card: { minHeight: 116, justifyContent: 'center', borderRadius: 20, cornerSmoothing: 1, overflow: 'hidden' },
  imageCard: { minHeight: 0, aspectRatio: 351 / 168 },
  copy: { padding: 16, gap: 4 },
  fixedCopy: { paddingVertical: 12 },
  fixedCaption: { fontSize: 14, lineHeight: 18 },
  image: { ...StyleSheet.absoluteFill },
  title: { fontFamily: fonts.display, fontSize: 24, lineHeight: 28, fontWeight: '900' },
  pressed: { opacity: 0.8 },
});
