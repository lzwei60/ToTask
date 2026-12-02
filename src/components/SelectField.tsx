import { useId, type ReactNode } from 'react';
import Select from 'antd/es/select';

export default function SelectField<Value extends string | number>({
  label,
  className = '',
  searchable = false,
  ...props
}: {
  label: ReactNode;
  className?: string;
  value: Value;
  options: { value: Value; label: string }[];
  onChange: (value: Value) => void;
  disabled?: boolean;
  searchable?: boolean;
}) {
  const id = useId();
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}</label>
      <Select<Value> id={id} showSearch={searchable && { optionFilterProp: 'label' }} {...props} />
    </div>
  );
}
