import type { SendCodeResponse } from '../../../../packages/shared/contracts/auth';

import type { NavigatorScreenParams } from '@react-navigation/native';

import type { CatalogCategory, CatalogEsim, CatalogTariff } from '../../../../packages/shared/contracts/catalog';
import type { TripPreferences } from '../home/recommendation';
import type { RootTabParamList } from './tabs';
import type { ProfileDocumentId } from '../screens/ProfileDocumentsScreen';

export type TariffScreenSelection = TripPreferences & { initialTariffId?: string; recommendedTariffId?: string };

export type RootStackParamList = {
  NotFound: undefined;
  SessionExpired: undefined;
  TariffLink: { esimId: string; tariff?: string };
  RegionLink: { categoryTitle: string; tariff?: string };
  OrderLink: { orderId: string; details?: string };
  InviteLink: { code?: string } | undefined;
  Main: NavigatorScreenParams<RootTabParamList> | undefined;
  TripSearch: undefined;
  Help: { installation?: boolean } | undefined;
  SupportFaq: { installation?: boolean } | undefined;
  EsimGuide: undefined;
  ProfileNotifications: undefined;
  ProfileDocuments: undefined;
  ProfileDocument: { id: ProfileDocumentId };
  Loyalty: { mode: 'invite' | 'exchange' };
  BonusPicker: undefined;
  BonusTariffs: { destination: CatalogEsim; regionTitle?: string };
  ProfileEdit: undefined;
  EmailSignIn: undefined;
  EmailCode: { challenge: SendCodeResponse; receivedAt: number; returnToCheckout?: boolean };
  Checkout: { country: CatalogEsim; tariff: CatalogTariff };
  OrderStatus: { orderId: string; openPayment?: boolean; details?: boolean; openTopUp?: boolean };
  WorldTariffs: { bundle: CatalogEsim | null } & TariffScreenSelection;
  CountryTariffs: { country: CatalogEsim } & TariffScreenSelection;
  RegionTariffs: { category: CatalogCategory } & TariffScreenSelection;
};
