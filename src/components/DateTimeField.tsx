import DatePicker from 'antd/es/date-picker';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import { useId } from 'react';

export default function DateTimeField({
  label,
  value,
  onChange,
  className = '',
}: {
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}</label>
      <DatePicker
        id={id}
        value={value ? dayjs(value) : null}
        format="YYYY-MM-DD HH:mm"
        showTime={{ format: 'HH:mm' }}
        popupAlign={{ overflow: { adjustX: true, adjustY: true, shiftX: true, shiftY: true } }}
        placeholder={`选择${label}`}
        onChange={(date) => onChange(date?.startOf('minute').toISOString() ?? null)}
      />
    </div>
  );
}
