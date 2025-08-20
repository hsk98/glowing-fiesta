export default async (): Promise<void> => {
  console.log('Cleaning up test environment...');
  
  // Close any open connections, cleanup test data, etc.
  // This runs after all tests are complete
  
  console.log('Test environment cleanup complete');
};