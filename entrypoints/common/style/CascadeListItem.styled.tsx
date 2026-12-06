import styled from 'styled-components';

import { StyledEllipsis } from './Common.styled';

export const StyledCascadeListItem = styled.div`
  display: flex;
  align-items: center;

  .tag-name,
  .group-name {
    max-width: 25%;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    cursor: pointer;

    .text {
      ${StyledEllipsis};
    }
  }
  .divider {
    display: inline-flex;
    flex: 0 0 auto;
    margin: 0 8px;
  }
  .tab-title {
    flex: 1 0 auto;
    display: inline-flex;
    align-items: center;
    cursor: pointer;
    .text {
      flex: 1;
      width: 0;
      ${StyledEllipsis};
    }
    .icon-open {
      flex: 0 0 auto;
      margin-left: 8px;
    }
  }
`;
