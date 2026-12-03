// A drop-down with the dates a player can choose (today + the next 13 days, rule 3).
import { useLanguage } from '../i18n.jsx';
import { formatDate } from '../format.js';

function DateSelect({ dates, value, onChange }) {
  const { t, lang } = useLanguage();

  // 'Sot', 'Nesër', then the date itself
  function label(date, index) {
    if (index === 0) return `${t('today')} · ${formatDate(date, lang)}`;
    if (index === 1) return `${t('tomorrow')} · ${formatDate(date, lang)}`;
    return formatDate(date, lang);
  }

  return (
    <label className="field">
      <span>{t('date')}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {dates.map((date, index) => (
          <option key={date} value={date}>
            {label(date, index)}
          </option>
        ))}
      </select>
    </label>
  );
}

export default DateSelect;
