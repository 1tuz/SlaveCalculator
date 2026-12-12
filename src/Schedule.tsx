import { useEffect, useRef } from 'react';
import { Download, X } from 'lucide-react';
import './schedule.css';

type ScheduleRow = {
  extra: number;
  month: number;
  payment: number;
  principal: number;
  interest: number;
  balance: number;
};

const money = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function exportCsv(rows: ScheduleRow[]) {
  const number = (value: number) => value.toFixed(2).replace('.', ',');
  const lines = [
    ['Месяц', 'Платёж', 'Основной долг', 'Из него досрочно', 'Проценты', 'Остаток долга'].join(';'),
    ...rows.map((row) => [row.month, number(row.payment), number(row.principal), number(row.extra), number(row.interest), number(row.balance)].join(';')),
  ];
  const url = URL.createObjectURL(new Blob(['\uFEFF', lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'график-платежей.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export default function Schedule({ rows, onClose }: { rows: Array<ScheduleRow>; onClose: () => void }) {
  const hasExtra = rows.some(row => row.extra > 0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => onCloseRef.current();
    dialog.addEventListener('close', handleClose);
    dialog.showModal();
    return () => {
      dialog.removeEventListener('close', handleClose);
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog ref={dialogRef} className="schedule-dialog" aria-labelledby="schedule-title" aria-describedby="schedule-description">
      <div className="schedule-shell">
        <header className="schedule-header">
          <div>
            <p className="schedule-eyebrow">Детали расчёта</p>
            <h2 id="schedule-title">График платежей</h2>
            <p id="schedule-description">Платежи по месяцам, в рублях</p>
          </div>
          <button className="schedule-close" type="button" aria-label="Закрыть график платежей" onClick={() => dialogRef.current?.close()}>
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="schedule-content">
          {rows.length ? (
            <div className="schedule-table-wrap" tabIndex={0} role="region" aria-label="Таблица графика платежей">
              <table className="schedule-table">
                <thead><tr><th scope="col">Месяц</th><th scope="col">Платёж</th><th scope="col">Основной долг</th>{hasExtra && <th scope="col">Из него досрочно</th>}<th scope="col">Проценты</th><th scope="col">Остаток долга</th></tr></thead>
                <tbody>
                  {rows.map((row, index) => (
                    <tr key={`${row.month}-${index}`}>
                      <th scope="row">{row.month}</th>
                      <td data-label="Платёж">{money.format(row.payment)}</td>
                      <td data-label="Основной долг">{money.format(row.principal)}</td>
                      {hasExtra && <td data-label="Из него досрочно">{money.format(row.extra)}</td>}
                      <td data-label="Проценты">{money.format(row.interest)}</td>
                      <td data-label="Остаток долга">{money.format(row.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="schedule-empty">Пока нет данных для графика платежей.</p>}
        </div>

        <footer className="schedule-footer">
          <span>{rows.length ? `Периодов: ${rows.length}` : 'Добавьте данные для расчёта'}</span>
          <button className="schedule-export" type="button" disabled={!rows.length} onClick={() => exportCsv(rows)}>
            <Download size={18} aria-hidden="true" /> Скачать CSV
          </button>
        </footer>
      </div>
    </dialog>
  );
}
