import React from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import './ReminderList.css';

const ReminderList = ({ reminders }) => {
  if (!reminders || reminders.length === 0) {
    return (
      <div className="reminder-list empty">
        <p>No reminders found</p>
      </div>
    );
  }

  const formatDate = (date) => {
    return new Date(date).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });
  };

  const getReminderStatus = (reminder) => {
    const now = new Date();
    const dueDate = new Date(reminder.dueDate);
    
    if (reminder.completed) {
      return 'completed';
    } else if (dueDate < now) {
      return 'overdue';
    } else if (dueDate - now < 24 * 60 * 60 * 1000) { // Less than 24 hours
      return 'urgent';
    }
    return 'upcoming';
  };

  const handleComplete = async (reminderId) => {
    try {
      await window.api.completeReminder(reminderId);
      // You might want to refresh the reminders list here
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
                  {formatDate(reminder.dueDate)}
                </p>
                
                {reminder.contactId && (
                  <p className="contact">
                    <i className="fas fa-user"></i>
                    <Link to={`/contacts/${reminder.contactId}`}>
                      {reminder.contactName}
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

ReminderList.propTypes = {
  reminders: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      title: PropTypes.string.isRequired,
      description: PropTypes.string,
      dueDate: PropTypes.string.isRequired,
      completed: PropTypes.bool.isRequired,
      contactId: PropTypes.string,
      contactName: PropTypes.string
    })
  ).isRequired
};

export default ReminderList; 