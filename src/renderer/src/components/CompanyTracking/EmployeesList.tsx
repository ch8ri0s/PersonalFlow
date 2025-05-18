import React from 'react';

interface EmployeesListProps {
  employees: any[];
}

export const EmployeesList: React.FC<EmployeesListProps> = ({ employees }) => {
  return (
    <div>
      <h3>Employees</h3>
      {/* TODO: Render list of employees */}
    </div>
  );
}; 