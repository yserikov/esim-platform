import { getPathFromState, type LinkingOptions } from '@react-navigation/native';
import type { RootStackParamList } from './stack';
import { invitePath, orderPath, publicShareOrigin, regionPath, tariffPath, worldPath } from './sharePaths';

type Route = { name: string; params?: object };

function pathForShareRoute(route?: Route): string | null {
  const params = route?.params as {
    country?: { id: string }; bundle?: { id: string }; category?: { title: string }; mode?: string;
    esimId?: string; categoryTitle?: string; orderId?: string; code?: string; initialTariffId?: string; tariff?: string; details?: string | boolean;
  } | undefined;
  switch (route?.name) {
    case 'TariffLink': return params?.esimId ? tariffPath(params.esimId, params.tariff) : null;
    case 'CountryTariffs': return params?.country ? tariffPath(params.country.id, params.initialTariffId) : null;
    case 'WorldTariffs': return params?.bundle ? tariffPath(params.bundle.id, params.initialTariffId) : worldPath;
    case 'RegionLink': return params?.categoryTitle ? regionPath(params.categoryTitle, params.tariff) : null;
    case 'RegionTariffs': return params?.category ? regionPath(params.category.title, params.initialTariffId) : null;
    case 'OrderLink':
    case 'OrderStatus': return params?.orderId ? orderPath(params.orderId, params.details === true || params.details === '1') : null;
    case 'Loyalty': return params?.mode === 'invite' ? invitePath : null;
    case 'InviteLink': return invitePath + (params?.code ? `?code=${encodeURIComponent(params.code)}` : '');
    default: return null;
  }
}

const origin = publicShareOrigin();
export const linking: LinkingOptions<RootStackParamList> = {
  prefixes: origin ? ['tursim://', origin] : ['tursim://'],
  config: {
    initialRouteName: 'Main',
    screens: {
      Main: { screens: { Search: '', Countries: 'countries', MyEsims: 'my-esims', Savings: 'savings', Profile: 'profile' } },
      Help: 'help',
      SupportFaq: 'help/faq',
      EsimGuide: 'profile/esim-guide',
      ProfileNotifications: 'profile/notifications',
      ProfileDocuments: 'profile/documents',
      ProfileDocument: 'profile/documents/:id',
      OrderLink: 'orders/:orderId',
      TariffLink: 'tariffs/:esimId',
      RegionLink: 'regions/:categoryTitle',
      WorldTariffs: 'world',
      InviteLink: 'invite',
      NotFound: '*',
    },
  },
  getPathFromState(state, options) {
    return pathForShareRoute(state.routes[state.index ?? state.routes.length - 1]) ?? getPathFromState(state, options);
  },
};
