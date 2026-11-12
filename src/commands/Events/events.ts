import { Message } from 'discord.js';

import { ICommand, SendableMessage } from '../../icommand';
import { getFinvizEventsTable } from './finviz-events';

const impact = ['', 'Low', 'Medium', 'High'];

export const EventsCommand: ICommand = {
  name: 'Events',
  helpDescription: '!events shows a list of market events for the day',
  showInHelp: true,
  trigger: (msg: Message) => msg.content.startsWith('!events'),
  command: async (message: SendableMessage) => {
    let table;
    try {
      table = await getFinvizEventsTable();
    } catch (error) {
      console.error('!events fetch failed:', error);
      await message.channel.send("Couldn't load today's events from Finviz right now.");
      return Promise.resolve();
    }
    // eslint-disable-next-line no-nested-ternary
    table.sort((a, b) => ((a.impact < b.impact) ? 1 : ((b.impact < a.impact) ? -1 : 0)));
    // Discord embeds allow at most 25 fields; table is sorted high-impact first.
    const fields = table.slice(0, 25).map((value) => ({
      name: value.release,
      value: `${value.date} ${value.time} Impact: ${impact[value.impact]} Expected: ${value.expected} Prior: ${value.prior} Actual: ${value.actual}`,
    }));

    message.channel.send({
      embeds: [{
        author: {
          name: message.client.user.username,
          icon_url: message.client.user.displayAvatarURL(),
        },
        color: 3447003,
        title: 'Market Events',
        fields,
      },
      ],
    }).catch((error) => {
		   // Error 50035 corresponds to empty field being sent to channel
		   if (error.code == 50035) {
			    message.channel.send("BORING DAY TODAY! (Or FinViz changed their website layout...)");
		   }
	  });
    return Promise.resolve();
  },
};
