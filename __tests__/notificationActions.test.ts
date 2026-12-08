jest.mock('expo-notifications', () => ({ setNotificationCategoryAsync: jest.fn() }));

import { answerFromAction } from '@/lib/notificationActions';

const id = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';

describe('answer from a notification button', () => {
  it('maps the two buttons on an event push', () => {
    expect(answerFromAction('going', `/events/${id}`)).toEqual({ eventId: id, response: 'yes' });
    expect(answerFromAction('not_going', `/events/${id}`)).toEqual({ eventId: id, response: 'no' });
  });

  it('ignores plain taps, other actions and other links', () => {
    expect(answerFromAction('expo.modules.notifications.actions.DEFAULT', `/events/${id}`)).toBeNull();
    expect(answerFromAction('going', '/messages')).toBeNull();
    expect(answerFromAction('going', `/events/${id}/extra`)).toBeNull();
    expect(answerFromAction('going', null)).toBeNull();
  });
});
