import DujiaoshouConnectionDashboard from '../../components/settings/dujiaoshou/DujiaoshouConnectionDashboard';
import ErrorBoundary from '../../components/util/ErrorBoundary';

const DujiaoshouScreen = () => {
  return (
    <ErrorBoundary>
      <DujiaoshouConnectionDashboard />
    </ErrorBoundary>
  );
};

export default DujiaoshouScreen;
