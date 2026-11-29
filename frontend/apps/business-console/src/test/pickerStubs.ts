// Page tests exercise the picker model contract without opening its popover.
export const datePickerStub = {
  props: ['modelValue', 'showTime', 'ariaInvalid', 'disabled', 'clearable'],
  emits: ['update:modelValue'],
  template: `<input :value="modelValue" :disabled="disabled"
    :aria-invalid="ariaInvalid || undefined"
    @input="$emit('update:modelValue', $event.target.value)" />`,
}

export const timePickerStub = {
  props: ['modelValue'],
  emits: ['update:modelValue'],
  template: `<input type="time" :value="modelValue"
    @input="$emit('update:modelValue', $event.target.value)" />`,
}
