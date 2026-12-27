import { registerRootComponent } from 'expo';

import { createStartupRoot } from './src/components/StartupBoundary';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
// Load the application while Metro is still evaluating the entry module.
// A later top-level require can report a fatal error before React catches it.
registerRootComponent(createStartupRoot(() => require('./App').default));
