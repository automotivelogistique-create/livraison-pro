import React from 'react';
import { LayoutGrid, ClipboardList, ScanLine } from 'lucide-react';

interface BottomNavBarProps {
  active: 'HOME' | 'SESSION_LIST' | 'SCAN_LIST';
  onHome: () => void;
  onSessions: () => void;
  onScan: () => void;
}

export const BottomNavBar: React.FC<BottomNavBarProps> = ({
  active,
  onHome,
  onSessions,
  onScan,
}) => {
  const navItems = [
    { key: 'HOME', label: 'Menu Principal', icon: LayoutGrid, handler: onHome },
    { key: 'SESSION_LIST', label: 'Session', icon: ClipboardList, handler: onSessions },
    { key: 'SCAN_LIST', label: 'Scan', icon: ScanLine, handler: onScan },
  ] as const;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 pb-[env(safe-area-inset-bottom)] bg-white border-t border-slate-200">
      <div className="grid grid-cols-3 h-14 md:h-12">
        {navItems.map(item => {
          const Icon = item.icon;
          const isActive = active === item.key;
          return (
            <button
              key={item.key}
              onClick={item.handler}
              className={`flex flex-col items-center justify-center gap-0.5 transition-colors ${
                isActive ? 'text-indigo-600' : 'text-slate-400 hover:text-slate-600'
              }`}
              style={{ minHeight: 44 }}
            >
              <Icon size={isActive ? 24 : 22} className={isActive ? 'fill-current' : ''} />
              <span className={`text-xs font-medium ${isActive ? 'font-semibold' : ''}`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};