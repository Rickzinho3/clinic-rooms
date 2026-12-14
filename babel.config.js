module.exports = function (api) {
  api.cache(true);
  return {
    // O babel-preset-expo do SDK 58 já inclui automaticamente o plugin do
    // react-native-worklets (Reanimated 4) quando o pacote está instalado —
    // não adicionar 'react-native-worklets/plugin' aqui de novo.
    // Este arquivo existe para deixar a configuração explícita (padrão do
    // template do Expo) em vez de depender do fallback do Metro.
    presets: ["babel-preset-expo"],
  };
};
