// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

interface CompanyDetailProps {
  company: any;
  employees?: any[];
}

export const CompanyDetail: React.FC<CompanyDetailProps> = ({
  company: _company,
  employees: _employees,
}) => {
  return (
    <div>
      <h2>Company Details</h2>
      {/* TODO: Render company info and employees */}
    </div>
  );
};
