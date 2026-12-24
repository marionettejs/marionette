import { Region, setDataApi, setDomApi } from 'marionette';
import { Collection, DataApi } from '@mnjs/data';
import HtmlDomApi from '@mnjs/html/marionette';
import { Board } from './board.js';

setDomApi(HtmlDomApi);
setDataApi(DataApi);
const region = new Region({ el: '#app' });
region.show(new Board({ collection: new Collection() }));
