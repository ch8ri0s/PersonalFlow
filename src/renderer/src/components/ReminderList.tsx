import React from 'react';
import { Link } from 'react-router-dom';
import './ReminderList.css';
import { Reminder } from '../types';

export interface ReminderListProps {
  reminders: Reminder[];
  onCompleteReminder?: (id: string) => void;
  onDeleteReminder?: (id: string) => void;
}

const ReminderList: React.FC<ReminderListProps> = ({ 
  reminders, 
  onCompleteReminder, 
  onDeleteReminder 
}) => {
  if (!reminders || reminders.length === 0) {
    return (
      <div className="reminder-list empty">
        <p>No reminders found</p>
      </div>
    );
  }

  const formatDate = (date: number | string): string => {
    return new Date(date).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });
  };

  const getReminderStatus = (reminder: Reminder): string => {
    const now = new Date();
    const dueDate = new Date(reminder.due_date);
    
    if (reminder.completed) {
      return 'completed';
    } else if (dueDate < now) {
      return 'overdue';
    } else if (dueDate.getTime() - now.getTime() < 24 * 60 * 60 * 1000) { // Less than 24 hours
      return 'urgent';
    }
    return 'upcoming';
  };

  const handleComplete = async (reminderId: string): Promise<void> => {
    try {
      await window.api.completeReminder(reminderId);
      if (onCompleteReminder) {
        onCompleteReminder(reminderId);
      }
    } catch (error) {
      console.error('Error completing reminder:', error);
    }
  };

  return (
    <div className="reminder-list">
      {reminders.map(reminder => {
        const status = getReminderStatus(reminder);
        
        return (
          <div key={reminder.id} className={`reminder-card ${status}`}>
            <div className="reminder-header">
              <h3>{reminder.title}</h3>
              <span className="status-badge">{status}</span>
            </div>
            
            <div className="reminder-content">
              <p className="description">{reminder.description}</p>
              
              <div className="reminder-meta">
                <p className="due-date">
                  <i className="fas fa-clock"></i>
                  {formatDate(reminder.due_date)}
                </p>
                
                {reminder.contact_id && (
                  <p className="contact">
                    <i className="fas fa-user"></i>
                    <Link to={`/contacts/${reminder.contact_id}`}>
                      {reminder.contact_name || 'Unknown Contact'}
                    </Link>
                  </p>
                )}
              </div>
            </div>
            
            <div className="reminder-actions">
              {!reminder.completed && (
                <button
                  className="complete-btn"
                  onClick={() => handleComplete(reminder.id)}
                >
                  <i className="fas fa-check"></i>
                  Complete
                </button>
              )}
              <Link
                to={`/reminders/${reminder.id}/edit`}
                className="edit-btn"
              >
                <i className="fas fa-edit"></i>
                Edit
              </Link>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default ReminderList; 