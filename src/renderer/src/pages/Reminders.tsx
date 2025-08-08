import React, { useState, useEffect } from 'react';
import { Link } from 'react-router';
import { FaPlus, FaCheck, FaClock, FaBell } from 'react-icons/fa';
import '../styles/Reminders.css';
import { Reminder } from '../types';
import { logger } from '../utils/logger';

interface ReminderApiResponse {
  success: boolean;
  message?: string;
  data?: Reminder[];
}

type FilterType = 'upcoming' | 'today' | 'overdue' | 'completed' | 'all';

const Reminders: React.FC = () => {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [activeFilter, setActiveFilter] = useState<FilterType>('upcoming');

  useEffect(() => {
    const loadReminders = async () => {
      setIsLoading(true);
      try {
        const result = await window.api.getUpcomingReminders();
        if (Array.isArray(result)) {
          setReminders(result);
        } else if (result && typeof result === 'object' && 'success' in result) {
          const apiResult = result as ReminderApiResponse;
          if (apiResult.success) {
            setReminders(apiResult.data || []);
          } else {
            logger.error('Failed to load reminders:', { message: apiResult.message });
          }
        } else {
          logger.error('Invalid response format:', { result });
        }
      } catch (error) {
        logger.error('Error loading reminders:', { error });
      } finally {
        setIsLoading(false);
      }
    };

    loadReminders();
  }, []);

  const handleMarkComplete = async (id: string): Promise<void> => {
    try {
      // In a real implementation, this would update the reminder status in the backend
      logger.info('Marking reminder as complete:', { id });
      // Optimistically update UI
      setReminders((prevReminders) =>
        prevReminders.map((reminder) =>
          reminder.id === id ? { ...reminder, completed: true } : reminder
        )
      );
    } catch (error) {
      logger.error('Error marking reminder as complete:', { error });
    }
  };

  const filteredReminders = reminders.filter((reminder) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (!reminder.due_date) {
      return false; // Skip reminders without a due date
    }

    const reminderDate = new Date(reminder.due_date);
    reminderDate.setHours(0, 0, 0, 0);

    const isOverdue = reminderDate < today && !reminder.completed;
    const isDueToday =
      reminderDate.getTime() === today.getTime() && !reminder.completed;
    const isUpcoming = reminderDate > today && !reminder.completed;
    const isCompleted = reminder.completed;

    switch (activeFilter) {
      case 'overdue':
        return isOverdue;
      case 'today':
        return isDueToday;
      case 'upcoming':
        return isUpcoming;
      case 'completed':
        return isCompleted;
      default:
        return true;
    }
  });

  return (
    <div className="reminders-container">
      <div className="section-header">
        <h2>Reminders</h2>
        <Link to="/reminders/new" className="btn btn-primary">
          <FaPlus /> New Reminder
        </Link>
      </div>

      <div className="reminder-filters">
        <button
          className={`filter-btn ${
            activeFilter === 'upcoming' ? 'active' : ''
          }`}
          onClick={() => setActiveFilter('upcoming')}
        >
          <FaClock /> Upcoming
        </button>
        <button
          className={`filter-btn ${activeFilter === 'today' ? 'active' : ''}`}
          onClick={() => setActiveFilter('today')}
        >
          <FaBell /> Today
        </button>
        <button
          className={`filter-btn ${activeFilter === 'overdue' ? 'active' : ''}`}
          onClick={() => setActiveFilter('overdue')}
        >
          <FaBell className="overdue" /> Overdue
        </button>
        <button
          className={`filter-btn ${
            activeFilter === 'completed' ? 'active' : ''
          }`}
          onClick={() => setActiveFilter('completed')}
        >
          <FaCheck /> Completed
        </button>
      </div>

      {isLoading ? (
        <div className="loading-indicator">
          <p>Loading reminders...</p>
        </div>
      ) : (
        <div className="reminders-list-container">
          {filteredReminders.length > 0 ? (
            <div className="reminders-list">
              {filteredReminders.map((reminder) => {
                if (!reminder.due_date) {
                  return null; // Skip rendering reminders without due date
                }
                
                const reminderDate = new Date(reminder.due_date);
                const today = new Date();
                today.setHours(0, 0, 0, 0);

                const isOverdue = reminderDate < today && !reminder.completed;
                const isDueToday =
                  reminderDate.getDate() === today.getDate() &&
                  reminderDate.getMonth() === today.getMonth() &&
                  reminderDate.getFullYear() === today.getFullYear() &&
                  !reminder.completed;

                return (
                  <div
                    className={`reminder-card ${isOverdue ? 'overdue' : ''} ${
                      isDueToday ? 'today' : ''
                    } ${reminder.completed ? 'completed' : ''}`}
                    key={reminder.id}
                  >
                    <div className="reminder-main">
                      <div className="reminder-info">
                        <h3>{reminder.title}</h3>
                        <p className="reminder-description">
                          {reminder.description}
                        </p>
                        <div className="reminder-meta">
                          <span className="reminder-date">
                            {reminderDate.toLocaleDateString()} at{' '}
                            {reminderDate.toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          {reminder.contact_id && (
                            <Link
                              to={`/contacts/${reminder.contact_id}`}
                              className="reminder-contact"
                            >
                              {reminder.contact_name}
                            </Link>
                          )}
                        </div>
                      </div>
                      <div className="reminder-actions">
                        {!reminder.completed && (
                          <button
                            className="btn btn-success"
                            onClick={() => handleMarkComplete(reminder.id)}
                          >
                            <FaCheck /> Complete
                          </button>
                        )}
                        <Link
                          to={`/reminders/${reminder.id}/edit`}
                          className="btn btn-outline"
                        >
                          Edit
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="empty-state">
              <p>
                {activeFilter === 'upcoming' && 'No upcoming reminders.'}
                {activeFilter === 'today' && 'No reminders due today.'}
                {activeFilter === 'overdue' && 'No overdue reminders.'}
                {activeFilter === 'completed' && 'No completed reminders.'}
              </p>
              <Link to="/reminders/new" className="btn btn-primary">
                <FaPlus /> Create Reminder
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default Reminders;
