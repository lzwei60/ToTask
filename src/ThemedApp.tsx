import ConfigProvider from 'antd/es/config-provider';
import darkAlgorithm from 'antd/es/theme/themes/dark';
import zhCN from 'antd/es/locale/zh_CN';
import { Check } from 'lucide-react';
import App from './App';
import { useColorScheme } from './lib/useColorScheme';

export default function ThemedApp() {
  const { isDark, toggleScheme } = useColorScheme();
  return (
    <ConfigProvider
      locale={zhCN}
      button={{ autoInsertSpace: false }}
      select={{ menuItemSelectedIcon: <Check size={15} aria-hidden="true" /> }}
      getPopupContainer={(trigger) => trigger?.closest('dialog') ?? document.body}
      theme={{
        algorithm: isDark ? darkAlgorithm : undefined,
        token: {
          colorPrimary: isDark ? '#a391ef' : '#7861d9',
          colorText: isDark ? '#eeedf4' : '#40394e',
          colorTextSecondary: isDark ? '#c5c2d1' : '#71697e',
          colorTextPlaceholder: isDark ? '#a5a2b5' : '#92899f',
          colorBorder: isDark ? '#555366' : '#e2dcea',
          ...(isDark && {
            colorBgBase: '#15161c',
            colorBgContainer: '#21222c',
            colorBgElevated: '#292a36',
            colorTextLightSolid: '#171321',
          }),
          fontFamily:
            "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif",
          fontSize: 13,
          borderRadius: 8,
          controlHeight: 38,
          controlHeightSM: 30,
        },
        components: {
          Button: { fontWeight: 500, primaryShadow: '0 2px 4px #58429926' },
          DatePicker: { cellWidth: 30, cellHeight: 24, timeColumnWidth: 40, timeColumnHeight: 208 },
          Select: {
            optionPadding: '8px 10px',
            optionHeight: 36,
            optionActiveBg: isDark ? '#2c2c3a' : '#f7f5fc',
            optionSelectedBg: isDark ? '#403653' : '#eee8ff',
            optionSelectedColor: isDark ? '#e2d8ff' : '#5c43ae',
          },
        },
      }}
    >
      <App isDark={isDark} onToggleScheme={toggleScheme} />
    </ConfigProvider>
  );
}
