import React, { createContext, useContext, useState, ReactNode } from 'react';
import { X } from 'lucide-react';

type AlertType = 'info' | 'warning' | 'error';

interface AlertAction {
  label: string;
  style?: 'primary' | 'secondary';
  action: () => void;
}

interface AlertState {
  message: string;
  type: AlertType;
  actions: AlertAction[];
}

interface AlertDialogContextType {
  showAlert: (
    message: string,
    options?: { type?: AlertType; actions?: AlertAction[] }
  ) => void;
}

const AlertDialogContext = createContext<AlertDialogContextType | undefined>(undefined);

export const useAlertDialog = (): AlertDialogContextType => {
  const ctx = useContext(AlertDialogContext);
  if (!ctx) {
    throw new Error('useAlertDialog must be used within an AlertDialogProvider');
  }
  return ctx;
};

const typeClasses: Record<AlertType, string> = {
  info: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  error: 'bg-rose-50 text-rose-800 border-rose-200',
};

export const AlertDialogProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [alert, setAlert] = useState<AlertState | null>(null);

  const showAlert = (
    message: string,
    options?: { type?: AlertType; actions?: AlertAction[] }
  ) => {
    const actions = options?.actions ?? [];
    const type = options?.type ?? 'info';
    if (actions.length === 0) {
      actions.push({ label: 'OK', style: 'primary', action: () => {} });
    }
    setAlert({ message, type, actions });
  };

  const handleClose = (action?: () => void) => {
    action && action();
    setAlert(null);
  };

  return (
    <AlertDialogContext.Provider value={{ showAlert }}>
      {children}
      {alert && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
          onClick={() => {
            const defaultAction = alert.actions.find(a => a.style === 'primary');
            handleClose(defaultAction?.action);
          }}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl max-w-md w-full mx-4 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`p-4 border-b ${typeClasses[alert.type]}`}
            >
              <p className="text-sm font-medium leading-relaxed whitespace-pre-line break-words">
                {alert.message}
              </p>
            </div>
            <div className="p-4 flex gap-2 justify-end">
              {alert.actions.map((act, idx) => (
                <button
                  key={idx}
                  onClick={() => handleClose(act.action)}
                  className={
                    act.style === 'primary'
                      ? 'px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-medium text-sm min-h-[44px] min-w-[44px] transition-colors'
                      : 'px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-medium text-sm min-h-[44px] min-w-[44px] transition-colors'
                  }
                >
                  {act.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </AlertDialogContext.Provider>
  );
};
