import { useState } from 'react'
import { useApp } from '../store/AppStore.jsx'
import { Banner, Button, Field, Input, Modal, Select, Textarea } from './ui.jsx'

export function MaintenanceModal({ machine, onClose }) {
  const { state, scheduleMaintenance, toast } = useApp()
  const [start, setStart] = useState('')
  const [duration, setDuration] = useState('60')
  const [note, setNote] = useState('')
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const startMs = new Date(start).getTime()
  const endMs = startMs + Number(duration) * 60000
  const affectedBookingCount = state.bookings.filter(
    (booking) =>
      booking.machineId === machine.id &&
      booking.status === 'upcoming' &&
      new Date(booking.start).getTime() < endMs &&
      new Date(booking.end).getTime() > startMs
  ).length

  async function handleScheduleMaintenance() {
    if (!Number.isFinite(startMs) || startMs <= Date.now()) {
      return setFormError('Choose a future start time.')
    }
    setSaving(true)
    const result = await scheduleMaintenance({
      machineId: machine.id,
      start: new Date(startMs).toISOString(),
      duration: Number(duration),
      note: note.trim(),
    })
    setSaving(false)
    if (!result.ok) {
      return setFormError(result.errors?.start || result.errors?.duration || result.message)
    }
    toast(`Maintenance scheduled. ${result.cancelled} booking(s) cancelled.`)
    onClose()
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={`Schedule maintenance · ${machine.label}`}
      subtitle={`Building ${machine.buildingId}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleScheduleMaintenance} disabled={saving}>Schedule</Button>
        </>
      }
    >
      <div className="stack">
        <Field label="Start date and time" required>
          <Input
            type="datetime-local"
            value={start}
            onChange={(event) => setStart(event.target.value)}
          />
        </Field>
        <Field label="Duration" required>
          <Select value={duration} onChange={(event) => setDuration(event.target.value)}>
            {[15, 30, 45, 60, 90, 120, 180, 240, 360, 480].map((n) => (
              <option key={n} value={n}>
                {n < 60 ? `${n} minutes` : `${n / 60} hour(s)`}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Note">
          <Textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={200}
            placeholder="e.g. Filter cleaning"
          />
        </Field>
        <Banner tone="info">
          {affectedBookingCount} upcoming booking(s) overlap this window. The affected bookings will be cancelled and students notified.
        </Banner>
        {formError && <Banner tone="danger">{formError}</Banner>}
      </div>
    </Modal>
  )
}
