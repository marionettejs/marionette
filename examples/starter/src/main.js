import { Region, setDomApi } from 'marionette';
import HtmlDomApi from '@mnjs/html/marionette';
import { Board } from './board.js';

setDomApi(HtmlDomApi);
const region = new Region({ el: '#app' });
region.show(new Board());
