export type BannerTone = 'blue' | 'lime' | 'neutral';
export type BannerPlacement = 'top' | 'below_savings';
export const bannerHeight = { min: 80, max: 480 } as const;

type BannerContent = {
  title: string;
  caption: string;
  tone: BannerTone;
  target_url: string | null;
  placement: BannerPlacement;
  height: number | null;
};

type BannerSettings = BannerContent & {
  position: number;
  enabled: boolean;
  starts_at: string | null;
  ends_at: string | null;
};

export type HomeBanner = BannerContent & { id: string; image_path: string | null };
export type AdminBanner = BannerSettings & {
  id: string;
  image_path: string | null;
  status: 'active' | 'scheduled' | 'expired' | 'disabled';
};

export type BannerWrite = BannerSettings & { image_base64?: string | null };
export type HomeBanners = { data: HomeBanner[] };
export type AdminBanners = { data: AdminBanner[] };
