import { WorldTariffsScreen } from '../screens/WorldTariffsScreen';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { FloatingTabBar } from '../components/FloatingTabBar';
import { MyEsimsScreen } from '../screens/MyEsimsScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { TripSearchScreen } from '../screens/TripSearchScreen';
import { CountriesScreen } from '../screens/CountriesScreen';
import { CountryTariffsScreen } from '../screens/CountryTariffsScreen';
import { RegionTariffsScreen } from '../screens/RegionTariffsScreen';
import { SavingsScreen } from '../screens/SavingsScreen';
import { EmailSignInScreen } from '../screens/EmailSignInScreen';
import { EmailCodeScreen } from '../screens/EmailCodeScreen';
import { LoyaltyScreen } from '../screens/LoyaltyScreen';
import { BonusPickerScreen } from '../screens/BonusPickerScreen';
import { BonusTariffsScreen } from '../screens/BonusTariffsScreen';
import { HelpScreen } from '../screens/HelpScreen';
import { SupportFaqScreen } from '../screens/SupportFaqScreen';
import { EsimGuideScreen } from '../screens/EsimGuideScreen';
import { ProfileDocumentsScreen, ProfileDocumentScreen } from '../screens/ProfileDocumentsScreen';
import { ProfileNotificationsScreen } from '../screens/ProfileNotificationsScreen';
import { ProfileEditScreen } from '../screens/ProfileEditScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { CheckoutScreen } from '../screens/CheckoutScreen';
import { OrderStatusScreen } from '../screens/OrderStatusScreen';
import { InviteLinkScreen, NotFoundScreen, OrderLinkScreen, RegionLinkScreen, SessionExpiredScreen, TariffLinkScreen } from '../screens/ServiceScreens';
import type { RootStackParamList } from './stack';
import { colors } from '../theme';
import { type RootTabParamList, tabs } from './tabs';

const Tab = createBottomTabNavigator<RootTabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();

function MainTabs() {
  const isFocused = useIsFocused();

  return (
    <Tab.Navigator
      initialRouteName="Search"
      backBehavior="history"
      tabBar={(props) => <FloatingTabBar {...props} isFocused={isFocused} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.background },
        animation: 'none',
      }}
    >
      {tabs.map((tab) => (
        <Tab.Screen
          key={tab.name}
          name={tab.name}
          component={tab.name === 'Search' ? HomeScreen : tab.name === 'Countries' ? CountriesScreen : tab.name === 'Profile' ? ProfileScreen : tab.name === 'Savings' ? SavingsScreen : MyEsimsScreen}
          options={{ title: tab.label }}
        />
      ))}
    </Tab.Navigator>
  );
}

export function AppNavigator() {
  return <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
    <Stack.Screen name="Main" component={MainTabs} />
    <Stack.Screen name="TripSearch" component={TripSearchScreen} options={{ gestureEnabled: false }} />
    <Stack.Screen name="Loyalty" component={LoyaltyScreen} />
    <Stack.Screen name="BonusPicker" component={BonusPickerScreen} options={{ presentation: 'transparentModal', animation: 'none', gestureEnabled: false, contentStyle: { backgroundColor: 'transparent' } }} />
    <Stack.Screen name="BonusTariffs" component={BonusTariffsScreen} />
    <Stack.Screen name="Help" component={HelpScreen} />
    <Stack.Screen name="SupportFaq" component={SupportFaqScreen} />
    <Stack.Screen name="EsimGuide" component={EsimGuideScreen} />
    <Stack.Screen name="ProfileNotifications" component={ProfileNotificationsScreen} />
    <Stack.Screen name="ProfileDocuments" component={ProfileDocumentsScreen} />
    <Stack.Screen name="ProfileDocument" component={ProfileDocumentScreen} />
    <Stack.Screen name="ProfileEdit" component={ProfileEditScreen} />
    <Stack.Screen name="EmailSignIn" component={EmailSignInScreen} options={{ presentation: 'transparentModal', animation: 'none', contentStyle: { backgroundColor: 'transparent' } }} />
    <Stack.Screen name="EmailCode" component={EmailCodeScreen} options={{ presentation: 'transparentModal', animation: 'none', contentStyle: { backgroundColor: 'transparent' } }} />
    <Stack.Screen name="WorldTariffs" component={WorldTariffsScreen} initialParams={{ bundle: null }} />
    <Stack.Screen name="CountryTariffs" component={CountryTariffsScreen} />
    <Stack.Screen name="RegionTariffs" component={RegionTariffsScreen} />
    <Stack.Screen name="Checkout" component={CheckoutScreen} options={{ presentation: 'transparentModal', animation: 'none', contentStyle: { backgroundColor: 'transparent' } }} />
    <Stack.Screen name="OrderStatus" component={OrderStatusScreen} />
    <Stack.Screen name="NotFound" component={NotFoundScreen} />
    <Stack.Screen name="SessionExpired" component={SessionExpiredScreen} options={{ gestureEnabled: false }} />
    <Stack.Screen name="TariffLink" component={TariffLinkScreen} />
    <Stack.Screen name="RegionLink" component={RegionLinkScreen} />
    <Stack.Screen name="OrderLink" component={OrderLinkScreen} />
    <Stack.Screen name="InviteLink" component={InviteLinkScreen} />
  </Stack.Navigator>;
}
