// SPDX-License-Identifier: EUPL-1.2
/**
 * BatchReview page
 *
 * Sequential batch review interface for processing multiple duplicate groups.
 * Wraps the BatchReviewQueue component with routing support.
 */

import React from 'react';
import { useNavigate } from 'react-router-dom';
import { BatchReviewQueue } from '../components/DuplicateManagement';

const BatchReview: React.FC = () => {
  const navigate = useNavigate();

  const handleComplete = () => {
    navigate('/duplicates');
  };

  return (
    <div className="p-6 max-w-7xl mx-auto" data-testid="batch-review-page">
      <BatchReviewQueue onComplete={handleComplete} />
    </div>
  );
};

export default BatchReview;
