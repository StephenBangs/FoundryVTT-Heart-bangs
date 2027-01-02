import {grantEffects} from '../ability/grants';

export default {
    'calling': function Calling(item) {
        const effectIds = new Map();
        return {
            get effects() {
                return grantEffects(item, effectIds);
            }
        };
    }
}
