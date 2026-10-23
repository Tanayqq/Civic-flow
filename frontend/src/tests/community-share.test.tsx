import React from 'react';
import {it,expect,vi} from 'vitest';
import {render,screen,fireEvent} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import '../i18n';
import {ShareControls} from '../features/complaints/CommunityShare';
import * as service from '../services/api';
it('requires a separately written public preview and consent before sharing',async()=>{
 const post=vi.spyOn(service,'apiRequest').mockResolvedValue({success:true,data:{token:'a'.repeat(64),active:true}});
 render(<MemoryRouter><ShareControls id="private-complaint"/></MemoryRouter>);
 const create=screen.getByRole('button',{name:'Create share link'});expect(create).toBeDisabled();
 fireEvent.change(screen.getByLabelText('Public issue summary'),{target:{value:'Litter beside a bin'}});fireEvent.change(screen.getByLabelText('Broad area (for example, a neighbourhood)'),{target:{value:'Sample area'}});expect(create).toBeDisabled();
 fireEvent.click(screen.getByRole('checkbox'));expect(create).not.toBeDisabled();fireEvent.change(screen.getByLabelText('Public issue summary'),{target:{value:'Litter beside a bin today'}});expect(screen.getByRole('checkbox')).not.toBeChecked();expect(create).toBeDisabled();fireEvent.click(screen.getByRole('checkbox'));fireEvent.click(create);
 expect(await screen.findByDisplayValue(new RegExp('/shared/a{64}$'))).toBeInTheDocument();
 expect(post).toHaveBeenCalledWith('/complaints/private-complaint/share',expect.objectContaining({body:JSON.stringify({summary:'Litter beside a bin today',area:'Sample area',consent:true})}));vi.restoreAllMocks();
});
