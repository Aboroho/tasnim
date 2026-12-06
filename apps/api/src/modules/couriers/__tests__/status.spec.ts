import { mapCourierStatus } from '../couriers.service';

describe('mapCourierStatus', () => {
  it('maps documented Steadfast statuses', () => {
    expect(mapCourierStatus('in_review')).toBe('BOOKED');
    expect(mapCourierStatus('delivered')).toBe('DELIVERED');
    expect(mapCourierStatus('partial_delivered')).toBe('DELIVERED');
    expect(mapCourierStatus('cancelled')).toBe('CANCELLED');
    expect(mapCourierStatus('cancelled_return_processing')).toBe('RETURNED');
    expect(mapCourierStatus('cancelled_return_received')).toBe('RETURNED');
  });

  it('is tolerant of unknown statuses', () => {
    expect(mapCourierStatus('something_new')).toBe('IN_TRANSIT');
    expect(mapCourierStatus(null)).toBeNull();
  });
});
