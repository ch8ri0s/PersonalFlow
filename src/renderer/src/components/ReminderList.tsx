import React from 'react';
import { Link } from 'react-router-dom';
import '../styles/ReminderList.css';
import { Reminder } from '../types/index';

export interface ReminderListProps {
  reminders: Reminder[];
  onComplete: (id: string) => void;
  title?: string;
}

const ReminderList: React.FC<ReminderListProps> = ({ reminders, onComplete, title = 'Reminders' }) => {
  const handleComplete = (id: string) => {
    window.api.invoke('reminder:save', { id, completed: 1 });
    onComplete(id);
  };

  if (!reminders || reminders.length === 0) {
    return (
      <div className="reminder-list-empty">
        <p>No upcoming reminders.</p>
      </div>
    );
  }

  const formatDate = (date: number | string): string => {
    return new Date(date).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  const getReminderStatus = (reminder: Reminder): string => {
    const now = new Date();
    const dueDate = reminder.due_date ? new Date(reminder.due_date) : null;

    if (reminder.completed) {
      return 'completed';
    } else if (dueDate && dueDate < now) {
      return 'overdue';
    } else if (dueDate && dueDate.getTime() - now.getTime() < 24 * 60 * 60 * 1000) {
      // Less than 24 hours
      return 'urgent';
    }
    return 'upcoming';
  };

  return (
    <div className="reminder-list-container">
      <h3 className="reminder-list-title">{title}</h3>
      <ul className="reminder-list">
        {reminders.map((reminder) => {
          const status = getReminderStatus(reminder);

          return (
            <li key={reminder.id} className="reminder-item">
              <div className="reminder-details">
                <p className="reminder-note">{reminder.note}</p>
                {reminder.contact_id && (
                  <Link to={`/contacts/${reminder.contact_id}`} className="reminder-contact-link">
                    View Contact
                  </Link>
                )}
                <p className="reminder-date">
                  Due: {new Date(reminder.remind_at).toLocaleDateString()}
                </p>
              </div>
              <button
                onClick={() => handleComplete(reminder.id)}
                className="reminder-complete-btn"
              >
                Complete
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default ReminderList;
