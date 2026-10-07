import { registerRootComponent } from 'expo';
import { setTelemetryEnabled } from 'react-native-executorch';

import App from './App';

// react-native-executorch sends anonymous download analytics (model name,
// locale country, OS) to Software Mansion by default. This app promises no
// analytics of any kind, so opt out before anything can download a model.
setTelemetryEnabled(false);

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
